import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InboxService } from '../inbox/inbox.service.js';
import { RabbitMqService } from '../rabbit-mq/rabbit-mq.service.js';
import { Channel } from 'amqplib';
import { DocumentsTopology } from './documents.topology.js';
import { DOCUMENTS_ROUTING_KEYS } from '../contracts/documents/constants.js';
import { RabbitMQEvent } from '../rabbit-mq/events.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Document } from '../entities/document.js';
import { Repository } from 'typeorm';
import { DocumentContents } from '../entities/document-contents.js';
import { DocumentParserService } from './parsing/document-parser.service.js';
import { DOCUMENTS_PARSING_RETRY_QUEUE } from '../contracts/documents/constants.js';
import { DOCUMENTS_PARSING_MAX_RETRIES } from '../contracts/documents/constants.js';
import {
  DoclingServiceUnavailableError,
  DoclingHttpError,
} from '@docling/docling-client';

@Injectable()
export class DocumentsConsumer implements OnApplicationBootstrap {
  private channel: Channel;
  private readonly logger = new Logger(this.constructor.name);

  constructor(
    private readonly inboxService: InboxService,
    private readonly rabbitMQService: RabbitMqService,
    private readonly documentsTopology: DocumentsTopology,
    private readonly documentParserService: DocumentParserService,
    @InjectRepository(Document)
    private readonly documentsRepo: Repository<DocumentContents>,
  ) {}

  async onApplicationBootstrap() {
    await this.startConsuming();
  }

  private async startConsuming() {
    await this.initialize();
    await this.consume();
  }

  private async initialize() {
    this.channel = await this.rabbitMQService.createConsumerChannel();

    await this.documentsTopology.setup(this.channel);
  }

  private async consume() {
    await this.channel.consume(
      DOCUMENTS_ROUTING_KEYS.uploaded,
      async (data) => {
        if (!data) {
          return;
        }

        const event = JSON.parse(data.content.toString()) as RabbitMQEvent & {
          parsingRetryCount?: number;
        };
        const manager = this.documentsRepo.manager;

        try {
          const done = await manager.transaction(async (manager) => {
            const entry = {
              messageId: event.eventId,
              consumer: this.constructor.name,
            };

            if (await this.inboxService.exists(entry, manager)) {
              return true;
            }

            if (
              (event.parsingRetryCount ?? 0) >= DOCUMENTS_PARSING_MAX_RETRIES
            ) {
              throw new Error('Document parsing exceeded the retry limit');
            }

            const completed = await this.documentParserService.parseAndSave(
              event.id,
              manager,
            );

            if (completed) {
              await this.inboxService.save(entry, manager);
            }

            return completed;
          });

          if (!done) {
            try {
              await this.rabbitMQService.publish({
                exchange: '',
                routingKey: DOCUMENTS_PARSING_RETRY_QUEUE,
                payload: {
                  ...event,
                  parsingRetryCount: (event.parsingRetryCount ?? 0) + 1,
                },
              });
            } catch (error) {
              this.logger.error(
                `Could not schedule parsing retry for document ${event.id}`,
                error,
              );
              this.channel.nack(data, false, true);

              return;
            }
          }

          this.channel.ack(data);
        } catch (error) {
          this.logger.error(`Failed to parse document ${event.id}`, error);

          if (
            error instanceof DoclingServiceUnavailableError ||
            (error instanceof DoclingHttpError &&
              (error.status === 429 || error.status >= 500))
          ) {
            try {
              await this.rabbitMQService.publish({
                exchange: '',
                routingKey: DOCUMENTS_PARSING_RETRY_QUEUE,
                payload: {
                  ...event,
                  parsingRetryCount: (event.parsingRetryCount ?? 0) + 1,
                },
              });
              this.channel.ack(data);
            } catch {
              this.channel.nack(data, false, true);
            }

            return;
          }

          try {
            await this.documentsRepo.manager.update(Document, event.id, {
              parsingTaskId: null,
              parsingError:
                error instanceof Error
                  ? error.message
                  : 'Document parsing failed',
            });
          } catch (updateError) {
            this.logger.error(
              `Could not record parsing failure for document ${event.id}`,
              updateError,
            );
            this.channel.nack(data, false, true);

            return;
          }

          this.channel.nack(data, false, false);
        }
      },
    );
  }
}
