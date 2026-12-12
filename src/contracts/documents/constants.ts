export const DOCUMENTS_GC_QUEUE = 'unused_documents_garbage_collector_queue';
export const DOCUMENTS_GC_QUEUE_JOB = 'cleanup_unused_documets';

export const DOCUMENTS_EXCHANGE = 'documents.events';
export const DOCUMENTS_DLQ_QUEUE = 'documents_dlq';
export const DOCUMENTS_DLX = 'documents_dlx';
export const DOCUMENTS_PREFETCH = 4;
export const DOCUMENTS_PARSING_RETRY_QUEUE = 'documents.parsing_retry';
export const DOCUMENTS_PARSING_RETRY_DELAY_MS = 30000;
export const DOCUMENTS_PARSING_MAX_RETRIES = 240;

export const DOCUMENTS_ROUTING_KEYS = {
  uploaded: 'documents.uploaded',
};
