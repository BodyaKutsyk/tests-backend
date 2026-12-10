import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EvaluationJob } from '../entities/evaluation-job.js';
import { InboxService } from '../inbox/inbox.service.js';
import { RabbitMQEvent } from '../rabbit-mq/events.js';

@Injectable()
export class EvaluationJobsService {
  constructor(
    @InjectRepository(EvaluationJob)
    private readonly jobs: Repository<EvaluationJob>,
    private readonly inbox: InboxService,
  ) {}

  async create(event: RabbitMQEvent, consumer: string): Promise<void> {
    await this.jobs.manager.transaction(async (manager) => {
      const entry = { messageId: event.eventId, consumer };

      if (await this.inbox.exists(entry, manager)) {
        return;
      }

      await manager
        .createQueryBuilder()
        .insert()
        .into(EvaluationJob)
        .values({ attempt: { id: event.id } })
        .orIgnore()
        .execute();
      await this.inbox.save(entry, manager);
    });
  }
}
