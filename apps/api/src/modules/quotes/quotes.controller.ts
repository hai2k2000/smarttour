import { FileInterceptor } from '@nestjs/platform-express';
import { fileUploadInterceptorOptions } from '../files/files.service';
import { QuoteMediaService } from './quote-media.service';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { ListQuotesQueryDto } from './dto/list-quotes-query.dto';
import { CreateQuoteComboDto, UpdateQuoteComboDto } from './dto/quote-combo.dto';
import { ConvertTourQuoteDto, CreateQuoteTourDto, QuoteApprovalDto, TourQuoteCommentDto, UpdateQuoteTourDto } from './dto/quote-tour.dto';
import { QuoteCommentsService } from './quote-comments.service';
import { QuotesService } from './quotes.service';

@ApiTags('quotes')
@Controller('quotes')
export class QuotesController {
  constructor(
    private readonly quotesService: QuotesService,
    private readonly quoteComments: QuoteCommentsService,
    private readonly quoteMedia: QuoteMediaService,
  ) {}

  @Get('tour-programs')
  @RequirePermissions('quote.view')
  tourProgramLibrary(@Query('search') search?: string) {
    return this.quoteMedia.programLibrary(search);
  }

  @Post('tours/:id/images')
  @RequirePermissions('quote.manage')
  @UseInterceptors(FileInterceptor('file', fileUploadInterceptorOptions()))
  addTourImage(@Param('id') id: string, @UploadedFile() file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined, @Body('caption') caption: string | undefined, @Req() request?: { user?: RequestUser }) {
    return this.quoteMedia.addImage(id, file, typeof caption === 'string' ? caption : undefined, request?.user);
  }

  @Delete('tours/:id/images/:imageId')
  @RequirePermissions('quote.manage')
  deleteTourImage(@Param('id') id: string, @Param('imageId') imageId: string, @Req() request?: { user?: RequestUser }) {
    return this.quoteMedia.removeImage(id, imageId, request?.user);
  }

  @Get('tours')
  @RequirePermissions('quote.view')
  listTours(@Query() query: ListQuotesQueryDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.listTourQuotes(query, request?.user);
  }

  @Get('tours/:id')
  @RequirePermissions('quote.view')
  tourDetail(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.getTourQuote(id, request?.user);
  }

  @Post('tours')
  @RequirePermissions('quote.manage')
  createTour(@Body() dto: CreateQuoteTourDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.createTourQuote(dto, request?.user);
  }

  @Put('tours/:id')
  @RequirePermissions('quote.manage')
  updateTour(@Param('id') id: string, @Body() dto: UpdateQuoteTourDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.updateTourQuote(id, dto, request?.user);
  }

  @Delete('tours/:id')
  @RequirePermissions('quote.manage')
  deleteTour(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.deleteTourQuote(id, request?.user);
  }

  @Post('tours/:id/approve')
  @HttpCode(200)
  @RequirePermissions('quote.approve')
  approveTour(@Param('id') id: string, @Body() dto: QuoteApprovalDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.approveTourQuote(id, dto, request?.user);
  }

  @Post('tours/:id/reject')
  @HttpCode(200)
  @RequirePermissions('quote.manage')
  rejectTour(@Param('id') id: string, @Body() dto: QuoteApprovalDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.rejectTourQuote(id, dto, request?.user);
  }

  @Post('tours/:id/convert')
  @HttpCode(200)
  @RequirePermissions('quote.manage', 'order.manage')
  convertTour(@Param('id') id: string, @Body() dto: ConvertTourQuoteDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.convertTourQuote(id, dto ?? {}, request?.user);
  }

  @Get('tours/:id/comments')
  @RequirePermissions('quote.view')
  tourComments(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quoteComments.list(id, request?.user);
  }

  @Post('tours/:id/comments')
  @RequirePermissions('quote.view')
  addTourComment(@Param('id') id: string, @Body() dto: TourQuoteCommentDto, @Req() request?: { user?: RequestUser }) {
    return this.quoteComments.add(id, dto, request?.user);
  }

  @Delete('tours/:id/comments/:commentId')
  @RequirePermissions('quote.view')
  deleteTourComment(@Param('id') id: string, @Param('commentId') commentId: string, @Req() request?: { user?: RequestUser }) {
    return this.quoteComments.remove(id, commentId, request?.user);
  }

  @Get('combos')
  @RequirePermissions('quote.view')
  listCombos(@Query() query: ListQuotesQueryDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.listComboQuotes(query, request?.user);
  }

  @Get('combos/:id')
  @RequirePermissions('quote.view')
  comboDetail(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.getComboQuote(id, request?.user);
  }

  @Post('combos')
  @RequirePermissions('quote.manage')
  createCombo(@Body() dto: CreateQuoteComboDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.createComboQuote(dto, request?.user);
  }

  @Put('combos/:id')
  @RequirePermissions('quote.manage')
  updateCombo(@Param('id') id: string, @Body() dto: UpdateQuoteComboDto, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.updateComboQuote(id, dto, request?.user);
  }

  @Delete('combos/:id')
  @RequirePermissions('quote.manage')
  deleteCombo(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.deleteComboQuote(id, request?.user);
  }

  @Post('combos/:id/create-quote')
  @HttpCode(200)
  @RequirePermissions('quote.manage')
  createQuoteFromCombo(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.createQuoteFromCombo(id, request?.user);
  }

  @Post('combos/:id/create-order')
  @HttpCode(200)
  @RequirePermissions('quote.manage')
  createOrderFromCombo(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.createOrderFromCombo(id, request?.user);
  }

  @Post('combos/:id/recalculate')
  @HttpCode(200)
  @RequirePermissions('quote.manage')
  recalculateCombo(@Param('id') id: string, @Req() request?: { user?: RequestUser }) {
    return this.quotesService.recalculateCombo(id, request?.user);
  }
}
