import { z } from 'zod';

const portType = z.coerce.number().min(0).max(65535);

export const envSchema = z
  .object({
    API_PORT: portType,
    POSTGRES_USER: z.string(),
    POSTGRES_DB: z.string(),
    POSTGRES_PASSWORD_FILE: z.string(),
    POSTGRES_PORT: portType,
    POSTGRES_HOST: z.string(),
    RABBITMQ_HOST: z.string(),
    RABBITMQ_PORT: portType,
    RABBITMQ_USER: z.string(),
    RABBITMQ_PASSWORD: z.string(),
    REDIS_QUEUE_HOST: z.string(),
    REDIS_QUEUE_PORT: portType,
    REDIS_CACHE_HOST: z.string(),
    REDIS_CACHE_PORT: portType,
    REDIS_PASSWORD: z.string(),
    JWT_PUBLIC_KEY: z.string().min(1),
    JWT_PRIVATE_KEY: z.string().min(1),
    REFRESH_TOKEN_PEPPER: z.string().min(1),
    DOCLING_API_KEY: z.string(),
    DOCLING_PORT: portType,
    DOCLING_HOST: z.string(),
    LLM_PROVIDER: z.enum(['ollama', 'openai']).default('ollama'),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().min(1).default('gpt-4o-mini'),
    OLLAMA_PORT: portType.optional(),
    OLLAMA_MODEL: z.string().optional(),
    OLLAMA_HOST: z.string().optional(),
    AWS_REGION: z.string(),
    STORAGE_ENDPOINT: z.string().optional(),
    STORAGE_PUBLIC_ENDPOINT: z.string().optional(),
    STORAGE_ACCESS_KEY: z.string(),
    STORAGE_SECRET_KEY: z.string(),
    STORAGE_BUCKET: z.string(),
    CDN_PORT: portType,
    CDN_HOST: z.string(),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === 'openai' && !env.OPENAI_API_KEY?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['OPENAI_API_KEY'],
        message: 'Required when LLM_PROVIDER is openai',
      });
    }

    if (env.LLM_PROVIDER === 'ollama') {
      for (const key of [
        'OLLAMA_HOST',
        'OLLAMA_PORT',
        'OLLAMA_MODEL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required when LLM_PROVIDER is ollama',
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validate(config: Record<string, unknown>) {
  const result = envSchema.safeParse(config);

  if (result.error) {
    const errors = z.flattenError(result.error);

    throw new Error(JSON.stringify(errors.fieldErrors));
  }

  return result.data;
}
