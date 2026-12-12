import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EvaluationJob } from '../entities/evaluation-job.js';
import { Evaluation } from '../entities/evaluation.js';
import { RabbitMqModule } from '../rabbit-mq/rabbit-mq.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { EvaluationJobsTopology } from './evaluation-jobs.topology.js';
import { EvaluationJobsConsumer } from './evaluation-jobs.consumer.js';
import { LlmModule } from '../llm/llm.module.js';
import { EvaluationWorkerService } from './evaluation-worker.service.js';
import { EvaluationJobsService } from './evaluation-jobs.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([EvaluationJob, Evaluation]),
    RabbitMqModule,
    InboxModule,
    LlmModule,
  ],
  providers: [
    EvaluationJobsTopology,
    EvaluationJobsConsumer,
    EvaluationJobsService,
    EvaluationWorkerService,
  ],
})
export class EvaluationJobsModule {}
