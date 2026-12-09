import { Channel } from 'amqplib';
import {
  EVALUATIONS_DLQ_QUEUE,
  EVALUATIONS_DLX,
  EVALUATIONS_EXCHANGE,
  EVALUATIONS_PREFETCH,
  EVALUATIONS_ROUTING_KEYS,
} from '../contracts/evaluations/constants.js';

export class EvaluationJobsTopology {
  async setup(channel: Channel) {
    await channel.assertExchange(EVALUATIONS_DLX, 'direct', {
      durable: true,
    });

    await channel.assertQueue(EVALUATIONS_DLQ_QUEUE, { durable: true });
    await channel.bindQueue(EVALUATIONS_DLQ_QUEUE, EVALUATIONS_DLX, 'to-dlq');
    await channel.assertQueue(EVALUATIONS_ROUTING_KEYS.queued, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': EVALUATIONS_DLX,
        'x-dead-letter-routing-key': 'to-dlq',
      },
    });

    await channel.assertExchange(EVALUATIONS_EXCHANGE, 'topic');
    await channel.bindQueue(
      EVALUATIONS_ROUTING_KEYS.queued,
      EVALUATIONS_EXCHANGE,
      'evaluations.*',
    );
    await channel.prefetch(EVALUATIONS_PREFETCH);
  }
}
