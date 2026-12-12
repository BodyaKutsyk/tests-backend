import { OutboxSavePayload, OutboxService } from '../outbox/outbox.service.js';
import { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  EVALUATIONS_EXCHANGE,
  EVALUATIONS_ROUTING_KEYS,
} from '../contracts/evaluations/constants.js';
import { Injectable, Logger } from '@nestjs/common';

interface PublishAttemptPayload {
  id: string;
  occurredAt: Date;
  eventId: string;
}

@Injectable()
export class AttemptsPublisher {
  private logger = new Logger(this.constructor.name);

  constructor(private readonly outboxService: OutboxService) {}

  async queue(attemptId: string, manager: EntityManager) {
    const occurredAt = new Date();
    const eventId = randomUUID();
    const payload: OutboxSavePayload<PublishAttemptPayload> = {
      type: EVALUATIONS_ROUTING_KEYS.queued,
      exchange: EVALUATIONS_EXCHANGE,
      aggregateId: attemptId,
      aggregateType: this.constructor.name,
      payload: {
        id: attemptId,
        occurredAt,
        eventId,
      },
    };

    await this.outboxService.save(payload, manager);
    this.logger.log(`Published attempt ${attemptId}`);
  }
}
