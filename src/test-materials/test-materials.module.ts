import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Document } from '../entities/document.js';
import { TestMaterialsController } from './test-materials.controller.js';
import { TestMaterialsService } from './test-materials.service.js';
import { DocumentsModule } from '../documents/documents.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Document]), DocumentsModule],
  controllers: [TestMaterialsController],
  providers: [TestMaterialsService],
})
export class TestMaterialsModule {}
