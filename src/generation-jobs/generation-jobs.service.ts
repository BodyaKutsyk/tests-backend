import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { GenerationJob } from '../entities/generation-job.js';
import { Repository } from 'typeorm';
import { NotFoundProblem } from '../exceptions/problem-errors.js';

@Injectable()
export class GenerationJobsService {
  constructor(
    @InjectRepository(GenerationJob)
    private readonly generationJobRepository: Repository<GenerationJob>,
  ) {}

  async getStatus(jobId: string, userId: string) {
    const job = await this.generationJobRepository.findOne({
      where: { id: jobId, user: { id: userId } },
      relations: { test: true },
    });

    if (!job) {
      throw new NotFoundProblem({ detail: 'Generation job not found' });
    }

    return {
      id: job.id,
      status: job.status,
      processed: job.processed,
      questionCount: job.questionCount,
      testId: job.test?.id ?? null,
    };
  }

  async checkUserAccess(
    generationJobId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      const generationJob = await this.generationJobRepository.findOne({
        where: { id: generationJobId, user: { id: userId } },
      });

      return Boolean(generationJob);
    } catch {
      return false;
    }
  }
}
