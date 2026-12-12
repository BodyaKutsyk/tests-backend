import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Attempt } from '../entities/attempt.js';
import { AttemptsService } from './attempts.service.js';
import { OutboxModule } from '../outbox/outbox.module.js';
import { AttemptsPublisher } from './attempts.publisher.js';

@Module({
  imports: [TypeOrmModule.forFeature([Attempt]), OutboxModule],
  providers: [AttemptsService, AttemptsPublisher],
  exports: [AttemptsService],
})
export class AttemptsModule {}
