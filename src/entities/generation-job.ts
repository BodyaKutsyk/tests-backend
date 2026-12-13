import {
  Column,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToOne,
  type Relation,
} from 'typeorm';
import { Base } from './base.js';
import { User } from './user.js';
import { Test } from './test.js';
import { Document } from './document.js';
import { QuestionType } from '../types/temporary.js';
import type { MaterialOptions } from '../test-materials/materials.js';
import type { GeneratedQuestion } from '../generation-jobs/workers/tests-generator-worker.service.js';

export enum GenerationJobStatus {
  Queued = 'queued',
  Generated = 'generated',
  Done = 'done',
  Failed = 'failed',
}

@Entity('generation_jobs')
export class GenerationJob extends Base {
  @Column({ enum: QuestionType, type: 'enum' })
  questionType: QuestionType;

  @Column({
    type: 'enum',
    enum: GenerationJobStatus,
    default: GenerationJobStatus.Queued,
  })
  status: GenerationJobStatus;

  @Column({ type: 'int' })
  questionCount: number;

  @Column({ type: 'jsonb', nullable: true })
  materialOptions: MaterialOptions | null;

  @Column({ type: 'int', default: 0 })
  processed: number;

  @Column({ type: 'jsonb', nullable: true })
  generationCheckpoint: {
    questions: GeneratedQuestion[];
    attempts: number;
    emptyBatches: number;
  } | null;

  @OneToOne(() => Test, (test) => test.generationJob, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'test_id' })
  test: Relation<Test | null>;

  @ManyToOne(() => User, (user) => user.generationJobs, {
    onDelete: 'RESTRICT',
    nullable: false,
  })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @ManyToMany(() => Document, (document) => document.generationJobs)
  @JoinTable({
    name: 'generation_job_documents',
    joinColumn: {
      name: 'generation_job_id',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'document_id',
      referencedColumnName: 'id',
    },
  })
  documents: Relation<Document[]>;
}
