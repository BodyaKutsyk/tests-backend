import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.schema.js';

@Injectable()
export class LlmService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  isLocal(): boolean {
    return this.config.get('LLM_PROVIDER') !== 'openai';
  }
}
