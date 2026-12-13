import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsDefined,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ArrayUnique,
  IsArray,
  IsUUID,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import { QuestionType } from '../../types/temporary.js';
import { PartialType } from '@nestjs/mapped-types';
import {
  BRAKE_OUTBOX_RELAY_NUM,
  BRAKE_TRANSACTION_NUM,
} from '../../utils/demos.js';
import { plainToInstance, Transform, Type } from 'class-transformer';

export class SectionSelectionDto {
  @IsUUID('4')
  documentId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  sectionIds: string[];
}

export class CreateTestDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  focus?: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => SectionSelectionDto)
  sections?: SectionSelectionDto[];

  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsNumber()
  @ValidateBy({
    name: 'allowedQuestionCount',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' &&
        ((value >= 1 && value <= 30) ||
          value === BRAKE_TRANSACTION_NUM ||
          value === BRAKE_OUTBOX_RELAY_NUM),
      defaultMessage: () => 'questionCount must be between 1 and 20',
    },
  })
  questionCount: number;

  @IsEnum(QuestionType)
  questionType: QuestionType;

  @ArrayNotEmpty()
  @ArrayMaxSize(5)
  @IsUUID(4, { each: true })
  files: string[];
}

export class UpdateTestDto extends PartialType(CreateTestDto) {}

export class AnswerValueDto {
  @IsOptional()
  @IsString()
  answer?: string;

  @IsOptional()
  @IsUUID('4')
  answerId?: string;
}

export class SubmitTestAttemptDto {
  @IsDefined()
  @ValidateNested({ each: true })
  @Transform(({ value }) => {
    const map = new Map<string, AnswerValueDto>();

    if (value && typeof value === 'object') {
      for (const [key, val] of Object.entries(value)) {
        map.set(key, plainToInstance(AnswerValueDto, val));
      }
    }

    return map;
  })
  answers: Map<string, AnswerValueDto>;
}
