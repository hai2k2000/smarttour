import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { RequestUser } from '../auth/data-scope';
import { FilesService } from '../files/files.service';
import { QuotesService } from './quotes.service';

type UploadFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

export const QUOTE_IMAGE_MAX = 30;

/**
 * Photo gallery on a tour quote and the tour-program library used to fill a quote's itinerary
 * (TourKit: thư viện ảnh báo giá, lấy lịch trình từ chương trình tour).
 */
@Injectable()
export class QuoteMediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotes: QuotesService,
    private readonly files: FilesService,
  ) {}

  async addImage(quoteId: string, file: UploadFile | undefined, caption: string | undefined, user?: RequestUser) {
    await this.quotes.getTourQuote(quoteId, user);
    if (file && !String(file.mimetype || '').startsWith('image/')) throw new BadRequestException('Chỉ tải lên file ảnh (JPG, PNG, WEBP...).');
    const count = await this.prisma.tourQuoteImage.count({ where: { quoteId } });
    if (count >= QUOTE_IMAGE_MAX) throw new BadRequestException(`Mỗi báo giá tối đa ${QUOTE_IMAGE_MAX} ảnh.`);
    const upload = await this.files.upload(file, `quotes/${quoteId}`, user?.id);
    try {
      return await this.prisma.tourQuoteImage.create({
        data: { quoteId, fileName: upload.fileName, fileUrl: upload.url, caption: caption?.trim().slice(0, 300) || null, sortOrder: count, uploadedBy: user?.id ?? null },
      });
    } catch (error) {
      await this.files.removeQuietly(upload.objectKey);
      throw error;
    }
  }

  async removeImage(quoteId: string, imageId: string, user?: RequestUser) {
    await this.quotes.getTourQuote(quoteId, user);
    const image = await this.prisma.tourQuoteImage.findFirst({ where: { id: imageId, quoteId } });
    if (!image) throw new NotFoundException('Không tìm thấy ảnh.');
    await this.prisma.tourQuoteImage.delete({ where: { id: imageId } });
    await this.files.removeIfPresent(this.files.objectKeyFromUrl(image.fileUrl)).catch(() => undefined);
    return { ok: true };
  }

  /** Tour programs with their day-by-day itinerary, for "Lấy lịch trình từ thư viện". Read-only, no prices. */
  async programLibrary(search?: string) {
    const term = search?.trim();
    return this.prisma.tourProgram.findMany({
      where: term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { code: { contains: term, mode: 'insensitive' } }, { route: { contains: term, mode: 'insensitive' } }] } : {},
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: { id: true, code: true, name: true, route: true, durationDays: true, itineraryDays: { orderBy: { dayNumber: 'asc' }, select: { dayNumber: true, title: true, description: true } } },
    });
  }
}
