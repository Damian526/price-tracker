import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { TrackersService } from './trackers.service';
import { CreateTrackerDto } from './dto/create-tracker.dto';
import { Throttle } from '@nestjs/throttler';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';

@Controller('trackers')
export class TrackersController {
  constructor(private readonly trackersService: TrackersService) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  create(@Body() createTrackerDto: CreateTrackerDto) {
    return this.trackersService.create(createTrackerDto);
  }

  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post(':id/check')
  triggerCheck(@Param('id', ParseObjectIdPipe) id: string) {
    return this.trackersService.triggerManualScrape(id);
  }

  @Get()
  findAll() {
    return this.trackersService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseObjectIdPipe) id: string) {
    return this.trackersService.findOne(id);
  }

  @Get(':id/history')
  getHistory(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
  ) {
    return this.trackersService.getHistory(id, days);
  }
  @Delete(':id')
  remove(@Param('id', ParseObjectIdPipe) id: string) {
    return this.trackersService.remove(id);
  }
}
