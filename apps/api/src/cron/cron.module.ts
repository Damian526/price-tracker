import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Tracker, TrackerSchema } from '@price-tracker/database';
import { MessagingModule } from '../messaging/messaging.module';
import { CronService } from './cron.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Tracker.name, schema: TrackerSchema }]),
    MessagingModule,
  ],
  providers: [CronService],
})
export class CronModule {}
