import { Base } from './base.js';
import {
  Entity,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { QuestionType } from '../types/temporary.js';
import { Test } from './test.js';
import { AnswerOption } from './answer-option.js';
import { Response } from './response.js';

@Entity('questions')
export class Question extends Base {
  @Column({
    type: 'enum',
    enum: QuestionType,
    default: QuestionType.MultipleChoice,
  })
  questionType: QuestionType;

  @Column({ type: 'text' })
  value: string;

  @Column({ type: 'text', nullable: true, select: false })
  expectedAnswer: string | null;

  @Column({ type: 'text', nullable: true, select: false })
  sourceExcerpt: string | null;

  @ManyToOne(() => Test, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'test_id' })
  test: Relation<Test>;

  @OneToMany(() => AnswerOption, (answerOption) => answerOption.question, {
    cascade: ['insert'],
  })
  answerOptions: Relation<AnswerOption[]>;

  @OneToMany(() => Response, (response) => response.question)
  responses: Relation<Response[]>;
}
