import { Injectable } from '@nestjs/common';
import {
  concatMap,
  distinctUntilChanged,
  filter,
  map,
  Observable,
  ReplaySubject,
  takeWhile,
} from 'rxjs';
import { JobEvent } from './types/events.js';
import { GenerationJobStatus } from '../entities/generation-job.js';
import { GenerationJobsService } from './generation-jobs.service.js';

export type GenerationJobEvent = {
  id: number;
  event: JobEvent;
  type: string;
};

@Injectable()
export class GenerationJobsEventService {
  private lastId = 0;
  private readonly events$ = new ReplaySubject<GenerationJobEvent>(100);
  readonly published$ = this.events$.asObservable();

  constructor(private readonly jobs: GenerationJobsService) {}

  stream(jobId: string, userId: string) {
    const notifications = new Observable<void>((subscriber) => {
      const lastId = this.lastId;
      const subscription = this.events$
        .pipe(filter(({ id, event }) => id > lastId && event.id === jobId))
        .subscribe(() => subscriber.next());

      subscriber.next();

      return () => subscription.unsubscribe();
    });

    return notifications.pipe(
      concatMap(() => this.jobs.getStatus(jobId, userId)),
      distinctUntilChanged(
        (a, b) =>
          a.status === b.status &&
          a.processed === b.processed &&
          a.questionCount === b.questionCount &&
          a.testId === b.testId,
      ),
      takeWhile(
        (job) =>
          job.status !== GenerationJobStatus.Done &&
          job.status !== GenerationJobStatus.Failed,
        true,
      ),
      map((job) => ({ type: 'test.status', data: job })),
    );
  }

  publish(event: JobEvent) {
    this.events$.next({ id: ++this.lastId, event, type: event.type });
  }
}
