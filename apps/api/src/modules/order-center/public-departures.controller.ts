import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/permissions.decorator';
import { PublicDeparturesQueryDto } from './dto/public-departures-query.dto';
import { PublicDeparturesService } from './public-departures.service';

// Customer-facing schedule: no login, returns only departures marked publicSchedule.
@ApiTags('public')
@Public()
@Controller('public/departures')
export class PublicDeparturesController {
  constructor(private readonly service: PublicDeparturesService) {}

  @Get()
  list(@Query() query: PublicDeparturesQueryDto) {
    return this.service.list(query);
  }
}
