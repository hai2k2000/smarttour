import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { recalcOrderFromHoldGroups } from './order-hold-groups';

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;

/** Interval for the hold group expiry sweep; HOLD_GROUP_EXPIRY_INTERVAL_MS=0 turns the sweep off. */
export function holdGroupExpiryIntervalMs(raw = process.env.HOLD_GROUP_EXPIRY_INTERVAL_MS) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_INTERVAL_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_INTERVAL_MS;
  if (value === 0) return 0;
  return Math.max(value, 30_000);
}

/**
 * Periodically expires HOLDING hold groups whose holdUntil has passed and frees their seats, so the
 * departure's seat counts stay right even when nobody opens the order. Detail and write paths still
 * expire lazily; both paths lock the order row, so running on several API instances is safe.
 */
@Injectable()
export class OrderHoldGroupExpiryService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OrderHoldGroupExpiryService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    const interval = holdGroupExpiryIntervalMs();
    if (!interval) return;
    this.timer = setInterval(() => void this.sweep(), interval);
    this.timer.unref?.();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = new Date()) {
    if (this.running) return { orders: 0, failed: 0 };
    this.running = true;
    let orders = 0;
    let failed = 0;
    try {
      const stale = await this.prisma.orderHoldGroup.findMany({
        where: { status: 'HOLDING', holdUntil: { lt: now }, order: { deletedAt: null } },
        select: { orderId: true },
        distinct: ['orderId'],
        take: 200,
      });
      for (const { orderId } of stale) {
        try {
          await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
            await recalcOrderFromHoldGroups(tx, orderId);
          });
          orders += 1;
        } catch (error) {
          failed += 1;
          this.logger.warn(`Hold group expiry failed for order ${orderId}: ${(error as Error).message}`);
        }
      }
    } catch (error) {
      this.logger.warn(`Hold group expiry sweep failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
    if (orders || failed) this.logger.log(`Hold group expiry: ${orders} order(s) updated, ${failed} failed`);
    return { orders, failed };
  }
}
