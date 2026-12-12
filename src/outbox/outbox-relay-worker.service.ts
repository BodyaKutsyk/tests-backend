import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Outbox } from '../entities/outbox.js';
import { Repository, EntityManager, Not, In } from 'typeorm';
import { RabbitMqService } from '../rabbit-mq/rabbit-mq.service.js';
import { BRAKE_OUTBOX_RELAY_AGGREGATE_TYPE } from '../utils/demos.js';

const RELAY_WORKER_INTERVAL = 10_000;
const JOBS_PER_CALL = 20;

@Injectable()
export class OutboxRelayWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  constructor(
    @InjectRepository(Outbox)
    private readonly outboxRepository: Repository<Outbox>,
    private readonly rabbitMQService: RabbitMqService,
  ) {}
  private readonly logger = new Logger(this.constructor.name);
  private stopping = false;
  private timer?: ReturnType<typeof setTimeout>;
  private currentRun?: Promise<void>;

  async onApplicationBootstrap() {
    await this.run();
  }

  private async run(): Promise<void> {
    if (this.stopping) {
      return;
    }

    this.currentRun = this.processJobs(JOBS_PER_CALL)
      .catch((error: unknown) => {
        this.logger.error('Error in outbox worker', error);
      })
      .finally(() => {
        this.currentRun = undefined;

        if (!this.stopping) {
          this.timer = setTimeout(() => void this.run(), RELAY_WORKER_INTERVAL);
        }
      });

    await this.currentRun;
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer) {
      clearTimeout(this.timer);
    }
    await this.currentRun;
  }

  private async getPending(limit: number, manager: EntityManager) {
    return await manager
      .getRepository(Outbox)
      .createQueryBuilder('outbox')
      .where('outbox.published_at IS NULL')
      .orderBy('created_at', 'ASC')
      .limit(limit)
      .setLock('pessimistic_write')
      .setOnLocked('skip_locked')
      .orderBy('created_at', 'ASC')
      .getMany();
  }

  async processJobs(limit: number) {
    await this.outboxRepository.manager.transaction(async (manager) => {
      const disableRelay: string[] = [];
      const pendingJobs = await this.getPending(limit, manager);

      pendingJobs.forEach((job) => {
        job.attempts++;

        if (
          job.aggregateType === BRAKE_OUTBOX_RELAY_AGGREGATE_TYPE &&
          job.attempts === 1
        ) {
          disableRelay.push(job.id);
        }
      });
      await manager.getRepository(Outbox).save(pendingJobs);

      if (!pendingJobs.length) {
        return;
      }

      const promises = pendingJobs.map((job) => this.publish(job));
      const results = await Promise.allSettled(promises);
      const successIds: string[] = [];

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          successIds.push(pendingJobs[index].aggregateId);
        } else {
          this.logger.error(
            `Failed to publish job ${pendingJobs[index].id}:`,
            result.reason,
          );
        }
      });
      const publishedAt = new Date();

      await manager
        .createQueryBuilder()
        .update(Outbox)
        .set({ publishedAt })
        .where('aggregate_id in (:...ids)', { ids: successIds })
        .andWhere({
          id: Not(In(disableRelay)),
        })
        .execute();

      this.logger.log(`Published successfully ${successIds.length} jobs`);
    });
  }

  private async publish({ type, exchange, payload }: Outbox) {
    return this.rabbitMQService.publish({
      routingKey: type,
      exchange,
      payload,
    });
  }
}
