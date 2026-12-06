import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PublicDeparturesQueryDto } from './dto/public-departures-query.dto';
import { isFull, seatsLeft, vietnamTodayStart } from './public-departures';

// shortcut: status/region filters run in memory on at most this many departures; move to SQL if the public list grows past it.
const SCAN_LIMIT = 2000;

@Injectable()
export class PublicDeparturesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PublicDeparturesQueryDto) {
    const today = vietnamTodayStart();
    const and: Prisma.OrderWhereInput[] = [
      { publicSchedule: true, deletedAt: null, startDate: { not: null }, status: { in: [OrderStatus.UPCOMING, OrderStatus.RUNNING] } },
      { OR: [{ endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }] },
    ];
    const search = query.search?.trim();
    if (search) {
      and.push({ OR: ['name', 'route', 'tourCode'].map((field) => ({ [field]: { contains: search, mode: 'insensitive' } })) });
    }
    if (query.from || query.to) {
      and.push({ startDate: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } });
    }

    // Only fields that are safe to show to anyone: no customer, money totals, owner or notes.
    const orders = await this.prisma.order.findMany({
      where: { AND: and },
      select: {
        id: true, tourCode: true, name: true, route: true, marketGroup: true, startDate: true, endDate: true, status: true,
        publicPrice: true, seatTotal: true, seatSold: true, seatHeld: true, receiveDeadline: true,
      },
      orderBy: [{ startDate: 'asc' }, { name: 'asc' }],
      take: SCAN_LIMIT,
    });

    const all = orders.map(({ seatSold, seatHeld, ...order }) => ({
      ...order,
      seatsLeft: seatsLeft({ seatTotal: order.seatTotal, seatSold, seatHeld }),
      full: isFull({ seatTotal: order.seatTotal, seatSold, seatHeld }),
    }));
    const summary = {
      all: all.length,
      upcoming: all.filter((row) => row.status === OrderStatus.UPCOMING).length,
      running: all.filter((row) => row.status === OrderStatus.RUNNING).length,
      available: all.filter((row) => !row.full).length,
      full: all.filter((row) => row.full).length,
    };
    const regions = [...new Set(all.map((row) => row.marketGroup?.trim()).filter((region): region is string => Boolean(region)))].sort((a, b) => a.localeCompare(b, 'vi'));

    const rows = all
      .filter((row) => !query.region || row.marketGroup === query.region)
      .filter((row) => {
        if (query.status === 'UPCOMING' || query.status === 'RUNNING') return row.status === query.status;
        if (query.status === 'AVAILABLE') return !row.full;
        if (query.status === 'FULL') return row.full;
        return true;
      })
      .slice(0, query.take ?? 100)
      .map(({ full: _full, ...row }) => row);

    return { rows, summary, regions };
  }
}
