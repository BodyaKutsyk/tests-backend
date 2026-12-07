import { GenerationJobsEventService } from './generation-jobs-event.service.js';
import { GenerationJobsService } from './generation-jobs.service.js';
import { GenerationJobStatus } from '../entities/generation-job.js';
import { Repository } from 'typeorm';
import { GenerationJob } from '../entities/generation-job.js';

const queued = {
  id: 'job',
  status: GenerationJobStatus.Queued,
  processed: 0,
  questionCount: 2,
  testId: null,
};
const done = {
  ...queued,
  status: GenerationJobStatus.Done,
  processed: 2,
  testId: 'test',
};

describe('generation job status', () => {
  it('only retrieves a job belonging to the requesting user', async () => {
    const findOne = jest.fn().mockResolvedValue(null);
    const jobs = new GenerationJobsService({
      findOne,
    } as unknown as Repository<GenerationJob>);
    await expect(jobs.getStatus('job', 'user')).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(findOne).toHaveBeenCalledWith({
      where: { id: 'job', user: { id: 'user' } },
      relations: { test: true },
    });
  });

  it('returns and closes a stream for a completed job', async () => {
    const jobs = { getStatus: jest.fn().mockResolvedValue(done) };
    const events = new GenerationJobsEventService(
      jobs as unknown as GenerationJobsService,
    );
    const received: unknown[] = [];
    await new Promise<void>((resolve, reject) =>
      events
        .stream('job', 'user')
        .subscribe({
          next: (event) => received.push(event.data),
          complete: resolve,
          error: reject,
        }),
    );
    expect(received).toEqual([done]);
  });

  it('does not miss completion while the initial snapshot is loading', async () => {
    let finishSnapshot!: (value: typeof queued) => void;
    const snapshot = new Promise<typeof queued>((resolve) => {
      finishSnapshot = resolve;
    });
    const jobs = {
      getStatus: jest
        .fn()
        .mockReturnValueOnce(snapshot)
        .mockResolvedValue(done),
    };
    const events = new GenerationJobsEventService(
      jobs as unknown as GenerationJobsService,
    );
    const received: unknown[] = [];
    const completed = new Promise<void>((resolve, reject) =>
      events
        .stream('job', 'user')
        .subscribe({
          next: (event) => received.push(event.data),
          complete: resolve,
          error: reject,
        }),
    );
    events.publish({
      id: 'job',
      status: GenerationJobStatus.Done,
      type: 'test.status',
    });
    finishSnapshot(queued);
    await completed;
    expect(received).toEqual([queued, done]);
  });
});
