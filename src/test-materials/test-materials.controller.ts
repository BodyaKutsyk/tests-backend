import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { type AuthenticatedRequest } from '../types/request.js';
import { TestMaterialsService } from './test-materials.service.js';

@Controller('test-materials')
export class TestMaterialsController {
  constructor(private readonly materials: TestMaterialsService) {}

  @Get(':documentId/sections')
  getSections(
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materials.getSections(id, request.user.id);
  }

  @Post(':documentId/reindex')
  reindex(
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materials.reindex(id, request.user.id);
  }
}
