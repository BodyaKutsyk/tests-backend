import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  Sse,
  Get,
  Req,
} from '@nestjs/common';
import { TestsService } from './tests.service.js';
import {
  CreateTestDto,
  SubmitTestAttemptDto,
} from './types/tests-request.dto.js';
import { CreateTestResponseDto } from './types/tests-response.dto.js';
import { type Response } from 'express';
import { Observable } from 'rxjs';
import { GenerationJobsEventService } from '../generation-jobs/generation-jobs-event.service.js';
import { RequireHeaders } from '../guards/required-headers/required-headers.decorator.js';
import { type AuthenticatedRequest } from '../types/request.js';
import { GenerationJobsService } from '../generation-jobs/generation-jobs.service.js';
import { EvaluateTestResponse } from '../attempts/types/response.js';

const operations = new Map<string, CreateTestResponseDto>();

@Controller('tests')
export class TestsController {
  constructor(
    private readonly testsService: TestsService,
    private readonly generationJobEventService: GenerationJobsEventService,
    private readonly generationJobsService: GenerationJobsService,
  ) {}

  @RequireHeaders('X-Idempotency-Key')
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async create(
    @Body() createTestDto: CreateTestDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req: AuthenticatedRequest,
    @Headers('X-Idempotency-Key') idempotencyKey: string,
    @Headers('skip-publish') skipPublish?: string,
  ): Promise<CreateTestResponseDto> {
    const operation = operations.get(idempotencyKey);

    if (operation) {
      return operation;
    }
    const userId = req.user.id;

    const job = await this.testsService.create(
      createTestDto,
      userId,
      skipPublish === 'true',
    );

    operations.set(idempotencyKey, job);
    res.setHeader('Location', `/generation-jobs/${job.id}`);

    return job;
  }

  @Sse(':id/events')
  async sse(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<Observable<MessageEvent>> {
    await this.generationJobsService.getStatus(id, req.user.id);

    return this.generationJobEventService.stream(id, req.user.id);
  }

  @Get()
  getAll(@Req() request: AuthenticatedRequest) {
    const userId = request.user.id;

    return this.testsService.getAllByUserId(userId);
  }

  @Get(':id')
  getById(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    testId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user.id;

    return this.testsService.getByIdSerialized(testId, userId);
  }

  @Get(':id/attempts/:attemptId')
  getAttemptResult(
    @Param('id', new ParseUUIDPipe({ version: '4' })) testId: string,
    @Param('attemptId', new ParseUUIDPipe({ version: '4' })) attemptId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.testsService.getAttemptResult(
      testId,
      attemptId,
      request.user.id,
    );
  }

  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/attempts')
  attemptTest(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    testId: string,
    @Req() request: AuthenticatedRequest,
    @Body() answers: SubmitTestAttemptDto,
  ): Promise<EvaluateTestResponse> {
    const userId = request.user.id;

    return this.testsService.attempt(testId, userId, answers);
  }
}
