import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Env, validate } from './config/env.schema.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { readFile } from 'node:fs/promises';
import { UsersModule } from './users/users.module.js';
import { entitiesPath } from './data-source.js';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ProblemExceptionFilter } from './exceptions/problem-exception-filter.js';
import { AppValidationPipe } from './pipes/app-validation.pipe.js';
import { TestsModule } from './tests/tests.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { QuotasModule } from './quotas/quotas.module.js';
import { GenerationJobModule } from './generation-jobs/generation-jobs.module.js';
import { RabbitMqModule } from './rabbit-mq/rabbit-mq.module.js';
import { InboxModule } from './inbox/inbox.module.js';
import { RequireHeaderGuard } from './guards/required-headers/required-headers.guard.js';
import { RedisQueueModule } from './redis/queue/queue.module.js';
import { RedisCacheModule } from './redis/cache/cache.module.js';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Redis } from 'ioredis';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { DocumentsGarbageCollectorModule } from './documents-garbage-collector/documents-garbage-collector.module.js';
import { AuthModule } from './auth/auth.module.js';
import { QueryLogger } from './utils/query-logger.js';
import { DbCounterModule } from './db/db-counter.module.js';
import {
  AuthenticationGuard,
  AuthenticationModule,
} from '@nestjs/authentication';
import { RolesGuard } from './guards/roles.guard.js';
import { getSigningKey } from './auth/jwt/signing-key.js';
import { TestMaterialsModule } from './test-materials/test-materials.module.js';
import { EvaluationJobsModule } from './evaluation-jobs/evaluation-jobs.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      validate: process.env.NODE_ENV === 'test' ? undefined : validate,
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<Env, true>) => {
        const DB_PASSWORD_FILE = configService.get('POSTGRES_PASSWORD_FILE');
        const logger = new QueryLogger();
        const enableLogger = Boolean(process.env.INFISICAL_ENV === 'dev');

        return {
          type: 'postgres',
          host: configService.get('POSTGRES_HOST'),
          port: configService.get('POSTGRES_PORT'),
          username: configService.get('POSTGRES_USER'),
          password: async () =>
            (await readFile(DB_PASSWORD_FILE, 'utf-8')).trim(),
          database: configService.get('POSTGRES_DB'),
          namingStrategy: new SnakeNamingStrategy(),
          entities: [entitiesPath],
          logger,
          logging: enableLogger ? ['query'] : false,
        };
      },
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<Env, true>) => ({
        throttlers: [
          {
            ttl: 5_000,
            limit: 4,
          },
        ],
        storage: new ThrottlerStorageRedisService(
          new Redis({
            host: configService.get('REDIS_QUEUE_HOST'),
            port: configService.get('REDIS_QUEUE_PORT'),
            password: configService.get('REDIS_PASSWORD'),
          }),
        ),
      }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<Env, true>) => ({
        connection: {
          host: configService.get('REDIS_QUEUE_HOST'),
          port: configService.get('REDIS_QUEUE_PORT'),
          password: configService.get('REDIS_PASSWORD'),
        },
      }),
    }),
    ScheduleModule.forRoot(),
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<Env, true>) => ({
        accessToken: {
          key: getSigningKey(
            configService.get('JWT_PRIVATE_KEY'),
            configService.get('JWT_PUBLIC_KEY'),
          ),
          issuer: 'test-generator',
          audience: 'test-generator-api',
          alg: 'ES256',
          ttl: '5m',
        },
      }),
    }),
    InboxModule,
    RabbitMqModule,
    UsersModule,
    GenerationJobModule,
    TestsModule,
    TestMaterialsModule,
    DocumentsModule,
    QuotasModule,
    RedisQueueModule,
    RedisCacheModule,
    DocumentsGarbageCollectorModule,
    AuthModule,
    DbCounterModule,
    EvaluationJobsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useClass: AppValidationPipe,
    },
    {
      provide: APP_FILTER,
      useClass: ProblemExceptionFilter,
    },
    {
      provide: APP_GUARD,
      useClass: RequireHeaderGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthenticationGuard,
    },

    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    ...(process.env.INFISICAL_ENV === 'prod'
      ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }]
      : []),
  ],
})
export class AppModule {}
