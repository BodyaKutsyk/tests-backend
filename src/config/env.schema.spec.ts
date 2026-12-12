import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import { envSchema } from './env.schema.js';

describe('LLM configuration', () => {
  const config = {
    ...parse(readFileSync('.env.example')),
    CDN_PORT: '8080',
    CDN_HOST: 'localhost',
  };

  it('uses Ollama by default', () => {
    const { LLM_PROVIDER: _provider, ...withoutProvider } = config;

    expect(envSchema.parse(withoutProvider).LLM_PROVIDER).toBe('ollama');
  });

  it('requires an API key for OpenAI without requiring Ollama settings', () => {
    const {
      OLLAMA_HOST: _host,
      OLLAMA_PORT: _port,
      OLLAMA_MODEL: _model,
      ...withoutOllama
    } = config;
    const openai = { ...withoutOllama, LLM_PROVIDER: 'openai' };

    expect(envSchema.safeParse(openai).success).toBe(false);
    expect(
      envSchema.parse({ ...openai, OPENAI_API_KEY: 'test-key' }).LLM_PROVIDER,
    ).toBe('openai');
  });

  it('rejects unknown providers', () => {
    expect(
      envSchema.safeParse({ ...config, LLM_PROVIDER: 'unknown' }).success,
    ).toBe(false);
  });
});
