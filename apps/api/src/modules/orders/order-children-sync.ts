import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateOrderDto } from './dto/order.dto';
import { operationAmount, salesAmount } from './order-calculator';

type ChildInput = { id?: string | null };
type ChildData = Record<string, unknown>;
type ChildDelegate = {
  create(args: { data: ChildData; select: { id: true } }): Promise<{ id: string }>;
  createMany(args: { data: ChildData[] }): Promise<unknown>;
  deleteMany(args: { where: ChildData }): Promise<unknown>;
  findMany(args: { where: ChildData; select: { id: true } }): Promise<Array<{ id: string }>>;
  update(args: { where: { id: string }; data: ChildData }): Promise<unknown>;
};

@Injectable()
export class OrderChildrenSyncService {
  create(tx: Prisma.TransactionClient, orderId: string, dto: Partial<CreateOrderDto>) {
    return createOrderChildren(tx, orderId, dto);
  }

  sync(tx: Prisma.TransactionClient, orderId: string, dto: Partial<CreateOrderDto>) {
    return syncOrderChildren(tx, orderId, dto);
  }

  replace(tx: Prisma.TransactionClient, orderId: string, dto: Partial<CreateOrderDto>) {
    return syncOrderChildren(tx, orderId, dto);
  }
}

export async function createOrderChildren(tx: Prisma.TransactionClient, orderId: string, dto: Partial<CreateOrderDto>) {
  if (dto.guides) await insertRows(tx.orderGuide as unknown as ChildDelegate, orderId, dto.guides, guideData);
  if (dto.salesItems) await insertRows(tx.orderSalesItem as unknown as ChildDelegate, orderId, dto.salesItems, salesItemData);
  if (dto.operationItems) await insertRows(tx.orderOperationItem as unknown as ChildDelegate, orderId, dto.operationItems, operationItemData);
  if (dto.budgetItems) await insertRows(tx.orderBudgetItem as unknown as ChildDelegate, orderId, dto.budgetItems, budgetItemData);
  if (dto.members) await insertRows(tx.orderMember as unknown as ChildDelegate, orderId, dto.members, memberData);
  if (dto.itineraries) await insertRows(tx.orderItinerary as unknown as ChildDelegate, orderId, dto.itineraries, itineraryData);
  assertProfitShareTotal(dto.profitShares);
  if (dto.profitShares) await insertRows(tx.orderProfitShare as unknown as ChildDelegate, orderId, dto.profitShares, profitShareData);
  if (dto.handoverItems) await insertRows(tx.orderHandoverItem as unknown as ChildDelegate, orderId, dto.handoverItems, handoverItemData);
  if (dto.surveyQuestions) await insertRows(tx.orderSurveyQuestion as unknown as ChildDelegate, orderId, dto.surveyQuestions, surveyQuestionData);
  if (dto.terms) await insertRows(tx.orderTerm as unknown as ChildDelegate, orderId, dto.terms, termData);
}

export async function syncOrderChildren(tx: Prisma.TransactionClient, orderId: string, dto: Partial<CreateOrderDto>) {
  if (dto.guides) await syncRows(tx.orderGuide as unknown as ChildDelegate, orderId, dto.guides, guideData);
  if (dto.salesItems) await syncRows(tx.orderSalesItem as unknown as ChildDelegate, orderId, dto.salesItems, salesItemData);
  if (dto.operationItems) await syncRows(tx.orderOperationItem as unknown as ChildDelegate, orderId, dto.operationItems, operationItemData);
  if (dto.budgetItems) await syncRows(tx.orderBudgetItem as unknown as ChildDelegate, orderId, dto.budgetItems, budgetItemData);
  if (dto.members) await syncRows(tx.orderMember as unknown as ChildDelegate, orderId, dto.members, memberData);
  if (dto.itineraries) await syncRows(tx.orderItinerary as unknown as ChildDelegate, orderId, dto.itineraries, itineraryData);
  assertProfitShareTotal(dto.profitShares);
  if (dto.profitShares) await syncRows(tx.orderProfitShare as unknown as ChildDelegate, orderId, dto.profitShares, profitShareData);
  if (dto.handoverItems) await syncRows(tx.orderHandoverItem as unknown as ChildDelegate, orderId, dto.handoverItems, handoverItemData);
  if (dto.surveyQuestions) await syncRows(tx.orderSurveyQuestion as unknown as ChildDelegate, orderId, dto.surveyQuestions, surveyQuestionData);
  if (dto.terms) await syncRows(tx.orderTerm as unknown as ChildDelegate, orderId, dto.terms, termData);
}

async function insertRows<T extends ChildInput>(delegate: ChildDelegate, orderId: string, items: T[], mapData: (item: T, index: number) => ChildData | null) {
  const data = items.map((item, index) => mapData(item, index)).filter(isChildData).map((item) => ({ orderId, ...item }));
  if (data.length) await delegate.createMany({ data });
}

async function syncRows<T extends ChildInput>(delegate: ChildDelegate, orderId: string, items: T[], mapData: (item: T, index: number) => ChildData | null) {
  const existing = await delegate.findMany({ where: { orderId }, select: { id: true } });
  const existingIds = new Set(existing.map((item) => item.id));
  const seenIds = new Set<string>();
  const keepIds: string[] = [];
  const mappedItems = items.map((item, index) => ({ item, data: mapData(item, index) }));
  if (items.length > 0 && !mappedItems.some((row) => row.data) && items.every((item) => !text(item.id))) return;

  for (const { item, data } of mappedItems) {
    if (!data) continue;
    const id = text(item.id);
    if (!id) {
      const created = await delegate.create({ data: { orderId, ...data }, select: { id: true } });
      keepIds.push(created.id);
      continue;
    }
    if (seenIds.has(id)) throw new BadRequestException('Duplicate order child row id');
    if (!existingIds.has(id)) throw new BadRequestException('Order child row does not belong to this order');
    seenIds.add(id);
    keepIds.push(id);
    await delegate.update({ where: { id }, data });
  }

  await delegate.deleteMany({ where: keepIds.length ? { orderId, id: { notIn: keepIds } } : { orderId } });
}

function guideData(item: { guideId?: string | null; guideName?: string | null; phone?: string | null; language?: string | null; note?: string | null; advanceAmount?: number | null; collectedAmount?: number | null; spentAmount?: number | null; settlementStatus?: string | null }) {
  if (!text(item.guideName) && !text(item.guideId)) return null;
  return {
    guideId: text(item.guideId),
    guideName: text(item.guideName),
    phone: text(item.phone),
    language: text(item.language),
    note: text(item.note),
    advanceAmount: Number(item.advanceAmount) || 0,
    collectedAmount: Number(item.collectedAmount) || 0,
    spentAmount: Number(item.spentAmount) || 0,
    settlementStatus: item.settlementStatus === 'SETTLED' ? 'SETTLED' : null,
  };
}

function salesItemData(item: { serviceType?: string | null; supplierId?: string | null; serviceId?: string | null; description?: string | null; quantity?: number; serviceCount?: number; unitPrice?: number; vat?: number; note?: string | null }, index: number) {
  if (!hasSalesContent(item)) return null;
  const quantity = positiveNumber(item.quantity ?? 1, `Số lượng dòng doanh thu ${index + 1}`);
  const serviceCount = positiveNumber(item.serviceCount ?? 1, `Số lượt dịch vụ dòng doanh thu ${index + 1}`);
  const normalized = { ...item, quantity, serviceCount };
  return {
    serviceType: text(item.serviceType),
    supplierId: text(item.supplierId),
    serviceId: text(item.serviceId),
    description: text(item.description),
    quantity,
    serviceCount,
    unitPrice: item.unitPrice ?? 0,
    vat: item.vat ?? 0,
    amount: salesAmount(normalized),
    note: text(item.note),
    sortOrder: index,
  };
}

function operationItemData(item: { serviceType?: string | null; supplierId?: string | null; serviceId?: string | null; bookingCode?: string | null; serviceDate?: string | Date | null; quantity?: number; netPrice?: number; vat?: number; status?: string; note?: string | null }, index: number) {
  if (!hasOperationContent(item)) return null;
  const quantity = positiveNumber(item.quantity ?? 1, `Số lượng dòng chi phí ${index + 1}`);
  const normalized = { ...item, quantity };
  return {
    serviceType: text(item.serviceType),
    supplierId: text(item.supplierId),
    serviceId: text(item.serviceId),
    bookingCode: text(item.bookingCode),
    serviceDate: date(item.serviceDate),
    quantity,
    netPrice: item.netPrice ?? 0,
    vat: item.vat ?? 0,
    amount: operationAmount(normalized),
    status: item.status ?? 'WAITING',
    note: text(item.note),
    sortOrder: index,
  };
}

/** Sales estimate row (dự trù): stored for reference only, never part of order totals. */
function budgetItemData(item: { serviceType?: string | null; supplierId?: string | null; serviceId?: string | null; description?: string | null; quantity?: number; serviceCount?: number; netPrice?: number; vat?: number; note?: string | null }, index: number) {
  const hasContent = [item.serviceType, item.supplierId, item.serviceId, item.description, item.note].some((value) => text(value)) || numericValue(item.netPrice) > 0;
  if (!hasContent) return null;
  const quantity = positiveNumber(item.quantity ?? 1, `Số lượng dòng dự trù ${index + 1}`);
  const serviceCount = positiveNumber(item.serviceCount ?? 1, `Số lượt dòng dự trù ${index + 1}`);
  const netPrice = item.netPrice ?? 0;
  const vat = item.vat ?? 0;
  return {
    serviceType: text(item.serviceType),
    supplierId: text(item.supplierId),
    serviceId: text(item.serviceId),
    description: text(item.description),
    quantity,
    serviceCount,
    netPrice,
    vat,
    amount: quantity * serviceCount * netPrice * (1 + vat / 100),
    note: text(item.note),
    sortOrder: index,
  };
}

function memberData(item: { holdGroupId?: string | null; fullName?: string | null; gender?: string | null; birthday?: string | Date | null; phone?: string | null; email?: string | null; identityNumber?: string | null; issuedDate?: string | Date | null; expiryDate?: string | Date | null; nationality?: string | null; passengerType?: string | null; ticketNumber?: string | null; note?: string | null }, index: number) {
  const fullName = text(item.fullName);
  if (!fullName) return null;
  return {
    fullName,
    gender: text(item.gender),
    birthday: date(item.birthday),
    phone: text(item.phone),
    email: text(item.email),
    identityNumber: text(item.identityNumber),
    issuedDate: date(item.issuedDate),
    expiryDate: date(item.expiryDate),
    nationality: text(item.nationality),
    passengerType: text(item.passengerType),
    ticketNumber: text(item.ticketNumber),
    note: text(item.note),
    holdGroupId: text(item.holdGroupId),
    sortOrder: index,
  };
}

function itineraryData(item: { dayNo?: number; title?: string | null; content?: string | null; period?: string | null; destination?: string | null; meals?: string | null; hotel?: string | null; restaurant?: string | null; services?: string | null; note?: string | null }, index: number) {
  if (!text(item.title) && !text(item.content)) return null;
  return {
    dayNo: item.dayNo,
    title: text(item.title),
    content: text(item.content),
    period: text(item.period),
    destination: text(item.destination),
    meals: text(item.meals),
    hotel: text(item.hotel),
    restaurant: text(item.restaurant),
    services: text(item.services),
    note: text(item.note),
    sortOrder: index,
  };
}

function profitShareData(item: { staffName?: string | null; percent?: number | null; note?: string | null }, index: number) {
  const staffName = text(item.staffName);
  if (!staffName) return null;
  const percent = Number(item.percent) || 0;
  if (percent < 0 || percent > 100) throw new BadRequestException(`Tỷ lệ chia lợi nhuận dòng ${index + 1} phải từ 0 đến 100%`);
  return { staffName, percent, note: text(item.note), sortOrder: index };
}

/** Profit split rows must not hand out more than the whole profit. */
export function assertProfitShareTotal(rows?: Array<{ staffName?: string | null; percent?: number | null }>) {
  if (!rows) return;
  const total = rows.filter((row) => text(row.staffName)).reduce((sum, row) => sum + (Number(row.percent) || 0), 0);
  if (total > 100.0001) throw new BadRequestException(`Tổng tỷ lệ chia lợi nhuận là ${Math.round(total * 100) / 100}%, không được quá 100%`);
}

function handoverItemData(item: { itemName?: string | null; quantity?: number; note?: string | null }, index: number) {
  const itemName = text(item.itemName);
  if (!itemName) return null;
  return { itemName, quantity: positiveNumber(item.quantity ?? 1, `Số lượng bàn giao ${index + 1}`), note: text(item.note), sortOrder: index };
}

function surveyQuestionData(item: { question?: string | null; note?: string | null }, index: number) {
  const question = text(item.question);
  if (!question) return null;
  return { question, note: text(item.note), sortOrder: index };
}

function termData(item: { language?: string | null; terms?: string | null; notes?: string | null }) {
  return { language: item.language || 'VN', terms: text(item.terms), notes: text(item.notes) };
}

function isChildData(value: ChildData | null): value is ChildData {
  return value !== null;
}

function hasSalesContent(item: { serviceType?: string | null; supplierId?: string | null; serviceId?: string | null; description?: string | null; unitPrice?: number; vat?: number; note?: string | null }) {
  return Boolean(text(item.serviceType) || text(item.supplierId) || text(item.serviceId) || text(item.description) || text(item.note) || numericValue(item.unitPrice) !== 0 || numericValue(item.vat) !== 0);
}

function hasOperationContent(item: { serviceType?: string | null; supplierId?: string | null; serviceId?: string | null; bookingCode?: string | null; serviceDate?: string | Date | null; netPrice?: number; vat?: number; status?: string; note?: string | null }) {
  return Boolean(text(item.serviceType) || text(item.supplierId) || text(item.serviceId) || text(item.bookingCode) || item.serviceDate || text(item.note) || numericValue(item.netPrice) !== 0 || numericValue(item.vat) !== 0 || (item.status && item.status !== 'WAITING'));
}

function positiveNumber(value: unknown, label: string) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new BadRequestException(`${label} phải lớn hơn 0`);
  return number;
}

function numericValue(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function text(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function date(value?: string | Date | null) {
  return value ? new Date(value) : null;
}
