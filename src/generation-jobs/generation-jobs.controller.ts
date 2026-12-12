import { Controller, Get, Param, ParseUUIDPipe, Req } from '@nestjs/common';
import { type AuthenticatedRequest } from '../types/request.js';
import { GenerationJobsService } from './generation-jobs.service.js';

@Controller('generation-jobs')
export class GenerationJobsController {
  constructor(private readonly jobs: GenerationJobsService) {}

  @Get(':id')
  getStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.jobs.getStatus(id, req.user.id);
  }
}
