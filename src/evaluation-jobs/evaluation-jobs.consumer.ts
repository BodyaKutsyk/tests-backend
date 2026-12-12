import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { RabbitMqService } from '../rabbit-mq/rabbit-mq.service.js';
import { EvaluationJobsTopology } from './evaluation-jobs.topology.js';
import { Channel } from 'amqplib';
import { EVALUATIONS_ROUTING_KEYS } from '../contracts/evaluations/constants.js';
import { EvaluationJobsService } from './evaluation-jobs.service.js';
import { RabbitMQEvent } from '../rabbit-mq/events.js';

@Injectable()
export class EvaluationJobsConsumer implements OnModuleInit {
  private channel: Channel;
  private readonly logger = new Logger(EvaluationJobsConsumer.name);

  constructor(
    private readonly rabbitMQService: RabbitMqService,
    private readonly topology: EvaluationJobsTopology,
    private readonly jobs: EvaluationJobsService,
  ) {}

  async onModuleInit() {
    await this.startConsuming();
  }

  private async startConsuming() {
    await this.initialize();
    await this.consume();
  }

  private async initialize() {
    this.channel = await this.rabbitMQService.createConsumerChannel();

    await this.topology.setup(this.channel);
  }

  private async consume() {
    await this.channel.consume(
      EVALUATIONS_ROUTING_KEYS.queued,
      async (data) => {
        if (!data) {
          return;
        }

        let event: RabbitMQEvent;

        try {
          event = JSON.parse(data.content.toString()) as RabbitMQEvent;
        } catch {
          this.channel.nack(data, false, false);

          return;
        }

        try {
          await this.jobs.create(event, this.constructor.name);
          this.channel.ack(data);
        } catch (error) {
          this.logger.error('Could not create evaluation job', error);
          this.channel.nack(data, false, true);
        }
      },
    );
  }
}
