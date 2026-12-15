import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  PriceSnapshot,
  PriceSnapshotSchema,
  Tracker,
  TrackerSchema,
} from '@price-tracker/database';

import { MessagingModule } from '../messaging/messaging.module';
import { TrackersController } from './trackers.controller';
import { TrackersService } from './trackers.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Tracker.name, schema: TrackerSchema },
      { name: PriceSnapshot.name, schema: PriceSnapshotSchema },
    ]),
    MessagingModule,
  ],
  controllers: [TrackersController],
  providers: [TrackersService],
})
export class TrackersModule {}
