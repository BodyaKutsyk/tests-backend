import {
  Column,
  Check,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  type Relation,
} from 'typeorm';
import { EvaluationJob } from './evaluation-job.js';
import { Response } from './response.js';
import { Base } from './base.js';

@Entity('evaluations')
@Check('CHK_evaluations_score', '"score" BETWEEN 0 AND 100')
export class Evaluation extends Base {
  @Column({ type: 'text', nullable: true })
  explanation: string | null;

  @Column({ type: 'boolean', default: false })
  isCorrect: boolean;

  @Column({ type: 'smallint', default: 0 })
  score: number;

  @ManyToOne(() => EvaluationJob, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'evaluation_job_id' })
  evaluationJob: Relation<EvaluationJob>;

  @OneToOne(() => Response, (response) => response.evaluation, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'response_id' })
  response: Relation<Response>;
}
