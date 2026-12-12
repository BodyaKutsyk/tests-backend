import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Env } from '../config/env.schema.js';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { LlmService } from './llm.service.js';

@Module({
  imports: [
    AiModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Env, true>) => {
        if (configService.get('LLM_PROVIDER') === 'openai') {
          const openai = createOpenAICompatible({
            name: 'openai',
            baseURL: 'https://api.openai.com/v1',
            apiKey: configService.get('OPENAI_API_KEY'),
            supportsStructuredOutputs: true,
          });

          return {
            models: { default: openai(configService.get('OPENAI_MODEL')) },
            defaults: {
              timeout: '180s',
              providerOptions: { openai: { strictJsonSchema: false } },
            },
          };
        }
        const ollamaPort = configService.get('OLLAMA_PORT');
        const ollamaHost = configService.get('OLLAMA_HOST');
        const ollamaModel = configService.get('OLLAMA_MODEL');
        const ollamaUrl = `http://${ollamaHost}:${ollamaPort}/v1`;
        const ollama = createOpenAICompatible({
          name: 'ollama',
          baseURL: ollamaUrl,
          supportsStructuredOutputs: true,
        });

        return {
          models: {
            default: ollama(ollamaModel!),
          },
          defaults: {
            timeout: '180s',
          },
        };
      },
    }),
  ],
  providers: [LlmService],
  exports: [AiModule, LlmService],
})
export class LlmModule {}
