import { BaseWithDeleted } from './base.js';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToMany,
  ManyToOne,
  OneToMany,
  OneToOne,
  type Relation,
} from 'typeorm';
import { User } from './user.js';
import { Document } from './document.js';
import { GenerationJob } from './generation-job.js';
import { Attempt } from './attempt.js';
import { Question } from './question.js';

@Entity('tests')
export class Test extends BaseWithDeleted {
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string;

  @ManyToMany(() => Document, (document) => document.tests)
  documents: Relation<Document[]>;

  @OneToOne(() => GenerationJob, (generationJob) => generationJob.test)
  generationJob: Relation<GenerationJob>;

  @OneToMany(() => Attempt, (attempt) => attempt.test)
  attempts: Relation<Attempt[]>;

  @OneToMany(() => Question, (question) => question.test, {
    cascade: ['insert'],
  })
  questions: Relation<Question[]>;

  @Index('idx_tests_search_vector', { synchronize: false })
  @Column({
    name: 'search_vector',
    type: 'tsvector',
    generatedType: 'STORED',
    asExpression: "to_tsvector('simple', name || '')",
    insert: false,
    update: false,
  })
  searchVector: string;
}
