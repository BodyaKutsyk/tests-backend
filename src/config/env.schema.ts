import { z } from 'zod';

const portType = z.coerce.number().min(0).max(65535);

export const envSchema = z.object({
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
  OLLAMA_PORT: portType,
  OLLAMA_MODEL: z.string(),
  OLLAMA_HOST: z.string(),
  AWS_REGION: z.string(),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_PUBLIC_ENDPOINT: z.string().optional(),
  STORAGE_ACCESS_KEY: z.string(),
  STORAGE_SECRET_KEY: z.string(),
  STORAGE_BUCKET: z.string(),
  CDN_PORT: portType,
  CDN_HOST: z.string(),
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
