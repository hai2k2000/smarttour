import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';

type LinkLine = { id?: string | null; supplierId?: string | null; serviceId?: string | null };
type LinkInput = { salesItems?: LinkLine[]; operationItems?: LinkLine[]; budgetItems?: LinkLine[] };
type LinkCollection = 'salesItems' | 'operationItems' | 'budgetItems';

const LINK_COLLECTIONS: LinkCollection[] = ['salesItems', 'operationItems', 'budgetItems'];

const text = (value?: string | null) => value?.trim() || '';

/**
 * Supplier/service links on non-hotel orders (TourKit: chọn loại NCC → NCC → dịch vụ con).
 * Hotel bookings keep their stricter hotel-only validator.
 * A service must belong to the chosen supplier; new or changed links must point to active rows,
 * while an unchanged persisted row may keep a supplier or service that was deactivated later.
 */
export async function assertOrderSupplierServiceLinks(tx: Prisma.TransactionClient, type: string, input: LinkInput, current?: LinkInput) {
  if (type === 'HOTEL_BOOKING') return;
  const lines = LINK_COLLECTIONS.flatMap((collection) =>
    (input[collection] || []).map((line) => ({ collection, id: text(line.id), supplierId: text(line.supplierId), serviceId: text(line.serviceId) })),
  ).filter((line) => line.supplierId || line.serviceId);
  if (!lines.length) return;

  const persisted = new Map(
    LINK_COLLECTIONS.flatMap((collection) =>
      (current?.[collection] || [])
        .filter((line) => text(line.id))
        .map((line) => [`${collection}:${text(line.id)}`, `${text(line.supplierId)}:${text(line.serviceId)}`] as const),
    ),
  );
  const supplierIds = [...new Set(lines.map((line) => line.supplierId).filter(Boolean))];
  const serviceIds = [...new Set(lines.map((line) => line.serviceId).filter(Boolean))];
  const [suppliers, services] = await Promise.all([
    tx.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, status: true, deletedAt: true } }),
    tx.supplierService.findMany({ where: { id: { in: serviceIds } }, select: { id: true, supplierId: true, status: true, deletedAt: true } }),
  ]);
  const supplierById = new Map(suppliers.map((row) => [row.id, row]));
  const serviceById = new Map(services.map((row) => [row.id, row]));

  for (const line of lines) {
    if (!line.supplierId) throw new BadRequestException('Dịch vụ phải đi kèm nhà cung cấp');
    const supplier = supplierById.get(line.supplierId);
    if (!supplier) throw new BadRequestException('Nhà cung cấp không tồn tại');
    const service = line.serviceId ? serviceById.get(line.serviceId) : null;
    if (line.serviceId && !service) throw new BadRequestException('Dịch vụ không tồn tại');
    if (service && service.supplierId !== line.supplierId) throw new BadRequestException('Dịch vụ không thuộc nhà cung cấp đã chọn');
    const unchanged = Boolean(line.id && persisted.get(`${line.collection}:${line.id}`) === `${line.supplierId}:${line.serviceId}`);
    if (unchanged) continue;
    if (supplier.status !== 'ACTIVE' || supplier.deletedAt) throw new BadRequestException('Nhà cung cấp đang ngừng hoạt động');
    if (service && (service.status !== 'ACTIVE' || service.deletedAt)) throw new BadRequestException('Dịch vụ đang ngừng hoạt động');
  }
}

/** Active suppliers with their active services, for the order service pickers. */
export function listOrderServiceOptions(prisma: PrismaService) {
  return prisma.supplier.findMany({
    where: { deletedAt: null, status: 'ACTIVE' },
    select: {
      id: true,
      supplierCode: true,
      name: true,
      category: { select: { id: true, name: true } },
      supplierServices: {
        where: { deletedAt: null, status: 'ACTIVE' },
        select: { id: true, sku: true, serviceName: true, netPrice: true, sellingPrice: true },
        orderBy: [{ serviceName: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 1000,
  });
}

/** CRM customers matching a name or phone, for the order customer picker (TourKit: gõ tên hoặc SĐT). */
export function listOrderCustomerOptions(prisma: PrismaService, search: string | undefined, user?: RequestUser) {
  const keyword = search?.trim().slice(0, 100) ?? '';
  const where: Prisma.CustomerWhereInput = keyword
    ? { OR: [{ fullName: { contains: keyword, mode: 'insensitive' } }, { phone: { contains: keyword } }, { code: { contains: keyword, mode: 'insensitive' } }] }
    : {};
  where.status = { not: 'MERGED' };
  return prisma.customer.findMany({
    where: branchDepartmentScopeWhere<Prisma.CustomerWhereInput>(where, user),
    select: { id: true, code: true, fullName: true, phone: true, email: true, address: true, kind: true, type: { select: { name: true } } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 20,
  });
}
