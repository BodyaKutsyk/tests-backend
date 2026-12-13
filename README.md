# Test generator

## About

Test Generator is an educational AI-powered platform designed to help students study more efficiently by automatically generating tests from uploaded learning materials.
Users can upload .md or .txt documents and generate tests based on their content. Before generation, users can configure the number of questions and choose between open-ended and multiple-choice questions.

User stories:

- As a **student** I can upload .md or .txt files and receive tests for education.
- As a **student** I can configure test to set up how many questions I want to get
- As a **student** I can configure test to get an open-ended or multiple-choice type of answers

You can upload .md/.txt files, set an amount and get wanted tests. Also, you can choose whenever you need open-ended or multiple-choice tests.

## AI provider

The application uses Ollama by default. To use OpenAI for both generation and evaluation, set these variables in the Infisical environment used by the API:

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4o-mini
```

Restart the API after changing the settings. Switch back with `LLM_PROVIDER=ollama` and configure `OLLAMA_HOST`, `OLLAMA_PORT`, and `OLLAMA_MODEL`. OpenAI receives the document excerpts, questions, and answers needed for the requests. The `docker:start:dev` and `docker:start:prod` commands start Ollama and wait for its model only when `LLM_PROVIDER=ollama`. When using Docker Compose directly, add `--profile ollama` to start the local model; omit it for OpenAI.

## Production image and security

The production image uses a multi-stage build and a distroless Node.js runtime. It runs as `nonroot` without a shell; Infisical injects runtime secrets before starting the application. Docker Compose supplies the project ID and Infisical server address.

```bash
pnpm docker:start:prod
docker image inspect api_image --format 'User={{.Config.User}}'
docker run --rm --entrypoint /bin/sh api_image -c 'echo shell-present'
```

The shell command should fail because `/bin/sh` is absent. For a local Compose deployment, the non-root process must be able to read `secrets/db_password`; file permissions or ACLs may need adjustment.

### Build secret

The build stage accepts an optional BuildKit secret for demonstration. Set `BUILD_DEMO_SECRET` to a random value in the Infisical `dev` environment, then run:

```bash
pnpm infisical docker build --no-cache --progress=plain \
  --target prod \
  --secret id=build_demo_secret,env=BUILD_DEMO_SECRET \
  -t api_image:build-secret-demo .
```

The build checks that the mounted secret is non-empty without writing it to the image. Regular builds do not require the demo secret. For verification, compare its value with the output of `docker history --no-trunc`, `docker image inspect`, and every layer exported with `docker save`; use the same secret value that was supplied at build time. These checks are currently manual.

### Verified output

```text
User=nonroot:nonroot
exec: "/bin/sh": stat /bin/sh: no such file or directory
[Nest] LOG [NestApplication] Nest application successfully started
```

The shell error is expected for the distroless image. A build with the demo secret completed successfully, and the history check returned:

```text
OK: secret not found in image history
```

### Vulnerability scan

Install Trivy and scan the locally available image:

```bash
npm run scan
SCAN_IMAGE=api_image SCAN_THRESHOLD=20 npm run scan
```

The default image is `api_image:build-secret-demo` and the default threshold is 10. The script writes `reports/trivy-report.json`, counts fixable HIGH and CRITICAL vulnerability records, and passes when their total does not exceed the threshold. It exits with code 0 on pass, 1 on threshold failure, and 2 on scan or report errors.

## Domain

### User

Represents a registered platform user.

- `id: uuid`
- `email: string`
- `passwordHash: string`
- `firstName: string`
- `lastName: string`
- `createdAt: date`
- `updatedAt: date`
- `deletedAt: date | null`

### Document

Represents a file uploaded by a user and used as source material for test generation.

- `id: uuid`
- `storageKey: string`
- `name: string`
- `mimeType: string`
- `size: number`
- `userId: uuid`
- `createdAt: date`
- `updatedAt: date`
- `deletedAt: date | null`

### Test

Represents a generated test based on one or more source documents.

- `id: uuid`
- `name: string`
- `userId: uuid`
- `documentIds: uuid[]`
- `createdAt: date`
- `updatedAt: date`
- `deletedAt: date | null`

### Question

Represents a question within a test.

- `id: uuid`
- `testId: uuid`
- `type: "open-ended" | "multiple-choice"`
- `value: string`
- `createdAt: date`
- `updatedAt: date`

### AnswerOption

Represents an available answer option for a multiple-choice question.

- `id: uuid`
- `questionId: uuid`
- `value: string`
- `isCorrect: boolean`
- `createdAt: date`
- `updatedAt: date`

### GenerationJob

Represents the asynchronous process of generating a test from one or more documents.

- `id: uuid`
- `documentIds: uuid[]`
- `testId: uuid | null`
- `userId: uuid`
- `questionType: "open-ended" | "multiple-choice"`
- `questionCount: number`
- `status: "queued" | "parsing" | "generating" | "done" | "failed"`
- `createdAt: date`
- `updatedAt: date`

### Attempt

Represents a user's attempt to complete a test.

- `id: uuid`
- `testId: uuid`
- `userId: uuid`
- `score: number`
- `createdAt: date`
- `updatedAt: date`

### Response

Represents a user's answer to a question within a test attempt.

- `id: uuid`
- `questionId: uuid`
- `attemptId: uuid`
- `answerOptionId: uuid | null`
- `value: string | null`
- `createdAt: date`
- `updatedAt: date`

### EvaluationJob

Represents the asynchronous process of evaluating responses from a test attempt.

- `id: uuid`
- `attemptId: uuid`
- `status: "queued" | "evaluating" | "done" | "failed"`
- `createdAt: date`
- `updatedAt: date`

### Evaluation

Represents the evaluation result for a submitted response.

- `id: uuid`
- `responseId: uuid`
- `evaluationJobId: uuid`
- `isCorrect: boolean`
- `explanation: string | null`
- `createdAt: date`
- `updatedAt: date`

### Quota

Represents a resource usage limit assigned to a user.

- `id: uuid`
- `userId: uuid`
- `type: "storage" | "generation"`
- `maxLimit: number`
- `used: number`
- `createdAt: date`
- `updatedAt: date`

For `generation` quotas, `maxLimit` and `used` represent generation count. For `storage` quotas, they represent storage usage in bytes.

## Architecture decisions

## Trade-offs

1. The current implementation of the test generator doesn’t support PDF, images and other file types due to its complexity
2.

## Installation

Before starting the project, install the dependencies:

`pnpm install`

### OPENAPI

If you made some changes in the `openapi/openapi.yaml` update docs HTML file via `pnpm openapi:build`.
For validating `openapi.yml` use `pnpm openapi:lint` based on `redocly/cli`

### Testing

The project uses Jest. Run `pnpm test` for unit tests, `pnpm test:integration` for repository tests, and `pnpm test:e2e` for HTTP tests. Integration, e2e, and provider tests use disposable PostgreSQL containers through Testcontainers. Each run gets a clean database that is discarded afterward, which prevents tests from changing development data and reduces failures caused by shared or stale state. Pact provider verification uses the same disposable-database approach, while the Pact Broker runs separately with persistent storage so published contracts and verification results remain available between test runs.

### Pact contract tests

Pact uses consumer-driven contracts: the consumer test records the frontend's expected API behavior, then the provider verifier checks the API against that contract. Provider verification seeds its disposable database for the declared provider state and publishes the verification result to the broker on every run. The broker stores contract versions separately from the disposable test database, so test data can be safely reset without losing contract history or verification results.

Start the broker, PostgreSQL, RabbitMQ, and Redis dependencies:

```bash
pnpm infisical docker compose -f docker-compose.pact.yml up -d --wait
```

Run the consumer contract test, publish the generated contract, and verify the provider:

```bash
export PACT_BROKER_URL="${PACT_BROKER_URL:-http://localhost:9292}"
pnpm test:contract
```

The provider verification result is published by `verify:provider`. Check deployability for both participants separately: the first command checks the consumer (`frontend`), and the second checks the provider (`tests-api`). Run both commands because a deploy is safe only when the contracts for each participant are compatible with the versions recorded in the broker.

```bash
pnpm contract:can-i-deploy "$PACT_BROKER_URL"
pnpm contract:can-i-deploy:provider "$PACT_BROKER_URL"
```

For each command, a successful result reports that the participant version is safe to deploy and exits with status `0`. If the broker has no matching verification or reports an incompatible contract, the command reports that deployment is not safe and exits with a non-zero status. Treat both checks as required; a passing consumer check does not imply that the provider check passes, or vice versa.

#### CI result

In [GitHub Actions run](https://github.com/BodyaKutsyk/tests-backend/actions/runs/40947017588/job/123704943241?pr=11), both deployability checks passed:

| Participant checked    | Version | Contract partner | Partner version | Result         |
| ---------------------- | ------- | ---------------- | --------------- | -------------- |
| `frontend` (consumer)  | `0.1`   | `tests-api`      | `0.1`           | Safe to deploy |
| `tests-api` (provider) | `0.1`   | `frontend`       | `0.1`           | Safe to deploy |

The broker reported that all required verification results were published and successful. It also warned that no deployment environment was specified, so the result is not environment-specific.

---

## Configuration

### Environment variables

| Key                       | Description                                                                |
| ------------------------- | -------------------------------------------------------------------------- |
| `API_PORT`                | Host port mapped to the backend API.                                       |
| `POSTGRES_DB`             | Name of the PostgreSQL database.                                           |
| `POSTGRES_USER`           | PostgreSQL application user used by the backend.                           |
| `POSTGRES_USER_PASSWORD`  | Initial password for the PostgreSQL application user.                      |
| `POSTGRES_ADMIN`          | PostgreSQL administrator username.                                         |
| `POSTGRES_ADMIN_PASSWORD` | Password for the PostgreSQL administrator.                                 |
| `POSTGRES_PASSWORD_FILE`  | Path to the file containing the current rotated application user password. |
| `POSTGRES_PORT`           | Connection port to PostgreSQL.                                             |
| `POSTGRES_HOST`           | Host of the PostgreSQL server.                                             |
| `PACT_BROKER_DB_NAME`     | Name of the Pact Broker PostgreSQL database.                               |
| `PACT_BROKER_DB_USER`     | PostgreSQL username for the Pact Broker                                    |
| `PACT_BROKER_DB_PASSWORD` | PostgreSQL password for the Pact Broker                                    |
| `PACT_BROKER_PORT`        | Port exposed by the Pact Broker service                                    |
| `RABBITMQ_USER`           | Username used to authenticate with RabbitMQ                                |
| `RABBITMQ_PASSWORD`       | Password used to authenticate with RabbitMQ                                |
| `RABBITMQ_PORT`           | Port used to connect to the RabbitMQ                                       |
| `RABBITMQ_HOST`           | Host used to connect to the RabbitMQ                                       |
| `REDIS_QUEUE_HOST`        | Host used to connect to the Redis Queue                                    |
| `REDIS_QUEUE_PORT`        | Port used to connect to the Redis Queue                                    |
| `REDIS_CACHE_HOST`        | Host used to connect to the Redis Cache                                    |
| `REDIS_CACHE_PORT`        | Port used to connect to the Redis Cache                                    |
| `REDIS_PASSWORD`          | Password for the Redis                                                     |
| `JWT_PUBLIC_KEY`          | Secret used to verify and validate JWT                                     |
| `JWT_PRIVATE_KEY`         | Secret used to create and sign JWT                                         |
| `DOCLING_API_KEY`         | Docling API secret key                                                     |
| `DOCLING_PORT`            | Port used to connect to the Docling                                        |
| `DOCLING_HOST`            | Host used to connect to the Docling                                        |
| `OLLAMA_MODEL`            | AI model used in Ollama                                                    |
| `OLLAMA_PORT`             | Port used to connect to the Ollama                                         |
| `OLLAMA_HOST`             | Host used to connect to the Ollama                                         |

### How to start

1. Create an `.env.infisical` file base on `.env.infisical.example`
   For a better understanding of the available environment variables and their validation rules, see `src/config/env.schema.ts`.

2. Generate the required secrets:
   ```bash
   bash scripts/init-secrets.sh
   ```
3. Start the application in the required mode:
   ```bash
   pnpm docker:start:dev
   ```
   or
   ```bash
   pnpm docker:start:prod
   ```
4. Validate that `.env.example` is consistent with `env.schema.ts`:
   ```bash
   pnpm check:env
   ```

### How to rotate the database password

Before rotating the database password, make sure the database container is running and healthy.

Run:

```bash
bash rotate.sh
```

The script generates a new database password and applies the required changes.

### How to apply database indexes

Run to apply optimization indexes:

```bash
docker exec -i postgres psql -U ${POSTGRES_ADMIN} ${POSTGRES_DB} < db/indexes.sql
```

## Outbox and Idempotency

The generation job and its outbox event are created in the same transaction. The relay selects unpublished events with `SKIP LOCKED`, publishes them to RabbitMQ, and updates `published_at` after confirmation. The consumer inserts the inbox record and transitions the job from `queued` to `parsing` in one transaction; a duplicate message does not repeat the transition.

Results from the demo runs:

| Demo               | Observed values                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `demo:outbox`      | `requests=2`, `orders=1`, `outbox=1`, `published=1`, `deliveries=1`, `effect=1`, `processed=1` |
| `demo:crash-write` | `write-failed=1`, `orders=0`, `outbox=0`, `published=0`, `deliveries=0`, `effect=0`            |
| `demo:crash-relay` | `published=1`, `deliveries=2`, `applied=1`, `effect=1`, `processed=1`                          |

In these demos, `orders` counts generation jobs. `processed` counts inbox records, and the effect is measured by the job's state transition. In `crash-relay`, the first `published_at` update is deliberately skipped after publication, causing the relay to publish the event again.

The consumer's current effect is persisting the `parsing` state; a separate workflow performs the remaining generation steps. Automatic workflow recovery after a process restart has not yet been implemented.

The order `publish` → `UPDATE published_at` matters: marking an event as published before a failed publication would prevent the relay from retrying and cause message loss. A failure after publication can cause a duplicate, which the consumer deduplicates through the inbox.

## Grading

Run these commands from the repository root. Set `SKIP_VAULT=1` so `pnpm infisical` loads the development values from `.env.example` without contacting Infisical. The grading Compose override passes those values to the API containers and starts them directly.

```bash
export SKIP_VAULT=1
export POSTGRES_HOST=127.0.0.1
export RABBITMQ_HOST=127.0.0.1
export REDIS_CACHE_HOST=127.0.0.1
export REDIS_QUEUE_HOST=127.0.0.1
export JWT_PRIVATE_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 | base64 -w 0)"
export JWT_PUBLIC_KEY="$(printf '%s' "$JWT_PRIVATE_KEY" | base64 -d | openssl pkey -pubout | base64 -w 0)"
export REFRESH_TOKEN_PEPPER="$(openssl rand -hex 32)"
pnpm install --frozen-lockfile
pnpm infisical bash -c 'mkdir -p secrets; printf "%s" "$POSTGRES_USER_PASSWORD" > secrets/db_password'
pnpm infisical docker compose -f docker-compose.yaml -f docker-compose.grading.yml up -d --wait db pg_bouncer rabbitmq redis-cache redis-queue
pnpm build
pnpm migrate
pnpm seed
pnpm infisical docker compose -f docker-compose.yaml -f docker-compose.grading.yml up -d --build --wait api
pnpm demo:cache
pnpm demo:session
pnpm demo:ratelimit
pnpm demo:queue
pnpm demo:auth
pnpm demo:rbac
pnpm demo:reuse
```

The cache Redis is published on port 6380 and the queue Redis on port 6379. The API is published on port 5137 by the development example. `--wait` lets Redis and PostgreSQL become healthy before migrations and demos start. The rate limit demo starts two additional API containers on ports 3001 and 3002.

### File storage and CDN

The demos require a grader-accessible private S3 bucket and `AWS_REGION`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, and `STORAGE_SECRET_KEY` in the environment. Leave `STORAGE_ENDPOINT` unset for AWS S3; do not commit credentials.

With the API and supporting services running, execute:

```bash
pnpm demo:upload
pnpm demo:multipart
pnpm demo:cdn
```

The CDN demo recreates only its container to start with an empty cache; S3 objects are not deleted.

### Running without Infisical

Each demo runs through `pnpm infisical`. With `SKIP_VAULT=1`, `infisical.sh` loads missing development variables from `.env.example` and runs the demo without contacting Infisical.

### Backup and Restore Drill

To create a database backup manually:

```bash
pnpm infisical docker exec pg_backup /bin/sh scripts/backup.sh
```

The backup is created in `custom` PostgreSQL format (`-Fc`) together with metadata used for validation.

To run the restore drill:

```bash
pnpm infisical bash scripts/restore-drill.sh
```

The restore drill takes the latest backup, restores it into a clean temporary PostgreSQL container, compares the restored data with the saved metadata, and prints `MATCH` if validation succeeds. The temporary restore container is removed after the drill.

### Running the N+1 Demo

**1. Start the Docker services.**

With Infisical:

```bash
pnpm infisical docker compose up -d --wait
```

Without Infisical:

```bash
SKIP_VAULT=1 pnpm infisical docker compose up -d --wait
```

The `--wait` flag waits for the services to become running or healthy before proceeding.

**2. Run the N+1 demonstration.**

With Infisical:

```bash
pnpm infisical bash -c '
  POSTGRES_HOST=127.0.0.1 pnpm demo:nplus1
'
```

Without Infisical:

```bash
SKIP_VAULT=1 pnpm infisical bash -c '
  POSTGRES_HOST=127.0.0.1 pnpm demo:nplus1
'
```

`POSTGRES_HOST=127.0.0.1` overrides the Docker hostname because the demonstration runs directly on the host machine rather than inside a container.
Pass a sample size to compare query counts for different N values, for example `pnpm demo:nplus1 200`. The default is 50.

#### Results of n+1

```
Selecting up to 50 tests and users.
Before fix: 51 queries
After fix: 1 query
```

### When to use QueryBuilder and Repository

The project uses `Repository` for simple CRUD operations because it provides a straightforward and convenient API.

`QueryBuilder` is used for more complex queries involving `ORDER BY`, `GROUP BY`, and `JOIN` clauses, primarily for generating reports.

### Synchronize

The `synchronize` option in `DataSource` is disabled because the project uses migrations.

### `onDelete` in Entities

The application uses `RESTRICT` for relations referencing the `User` entity to prevent accidental hard deletion while dependent records still exist.

`CASCADE` is used for child entities that have no meaningful value after their parent entity is deleted.

`SET NULL` is used for optional relations where the child entity should remain after the referenced entity is deleted.

### Concurrency

#### 1. Atomic UPDATE vs Race Conditions (`pnpm demo:race`)

An atomic `UPDATE` with a conditional clause (`WHERE "used" + :amount <= "max_limit"`) was chosen to manage quota usage. This approach avoids unnecessary explicit row locking while preventing race conditions.

When running 50 concurrent transactions attempting to consume storage quota (max limit allows only 10 increments of 1024 bytes):

- **Attempts:** 50
- **Successful:** 10 (10 out of 50 succeeded)
- **Failed:** 40 (rejected due to quota limit)
- **Final quota used:** 10,240 / 10,240 (remaining: 0)
- **Over limit rows:** 0 (the invariant `used <= max_limit` holds)

```text
Attempts: 50
Successful: 10
Failed: 40
Final used: 10240
Final remaining quota: 0
Over limit rows: 0
Race condition invariant passed
```

#### 2. Job Queue with `SKIP LOCKED` (`pnpm demo:workers`)

To process queued generation jobs concurrently without collisions, workers use `SELECT ... FOR UPDATE SKIP LOCKED`. This allows each worker to pick up the next available job immediately without waiting on locks held by other workers.

Benchmark results processing a queue of 100 jobs (with 250ms processing time per job):

- **1 worker (sequential):** ~27.5 s
- **3 workers (concurrent with `SKIP LOCKED`):** **9.69 s**
- **Processed more than once:** 0 (no duplicate processing)

```text
[9.69 s] Workers did total: 100 operations
Processed more than once: 0
```

#### 3. Transaction Retry on Serialization Failure / Deadlock (`pnpm demo:retry`)

The retry mechanism handles two transient PostgreSQL error codes: `40001` (`serialization_failure`) and `40P01` (`deadlock_detected`). In both cases, PostgreSQL automatically aborts the affected transaction, requiring the operation to be retried in a new transaction after a short backoff.

Benchmark results with 2 concurrent workers updating quota under `SERIALIZABLE` isolation:

- **Total operations / attempts:** 20
- **Total retries:** 3 (handled error `40001` / `40P01` and succeeded on retry)
- **Final result:** All operations completed without data corruption or quota violations.

```text
[worker-1 | 0.1s] did total operations: 12
[worker-2 | 0.088s] did total operations: 8
Attempts: 20
Total retries: 3
```

### Postgres Connection Pool `transaction` mode

PgBouncer uses transaction mode to reuse database connections more efficiently. A client keeps the same PostgreSQL connection only during a transaction, and after COMMIT or ROLLBACK that connection returns to the pool. Because of this, session-level state is not reliable between transactions: regular SET, LISTEN, and session-level prepared statements may not work as expected across different transactions. SET LOCAL is safe because it only applies inside the current transaction.

## Trade-offs

### WebSocket vs SSE

| Criterion        | SSE                                          | WebSocket                                         |
| ---------------- | -------------------------------------------- | ------------------------------------------------- |
| Direction        | Server to client                             | Two-way                                           |
| Connection setup | HTTP response stream                         | WebSocket upgrade                                 |
| Reconnection     | Built in through `EventSource`               | Client must reconnect                             |
| Best fit         | Job status and notifications                 | Interactive, low-latency exchanges                |
| Infrastructure   | Works with standard HTTP proxies             | Requires WebSocket upgrade support                |
| Scaling events   | Needs shared event delivery across instances | Also needs shared event delivery across instances |

For this API, SSE is the simpler choice for one-way generation status updates. Use WebSocket when clients need to send frequent messages over the same connection.

With two or more API instances, events kept in memory are not shared. A client connected to another instance may miss an update. Shared event delivery is needed for both SSE and WebSocket.

### Redis: Cache, Sessions, Rate Limiting, and Queue Demo

The project uses two Redis services because eviction policy is configured per server. Cache Redis uses `allkeys-lru`, so it can evict cached data under memory pressure. BullMQ and sessions use a separate Redis service with `noeviction`, AOF, and a persistent Docker volume because this state must survive process restarts and must not be evicted.

Cache entries have a TTL to bound staleness. TTL jitter spreads expirations and reduces simultaneous cache misses.

If a stampede lock expires or its owner crashes, requests may repeat the database read. This is acceptable here because the lock only avoids duplicate reads: the failure can increase database load but does not corrupt business data. A business invariant would need a stronger mechanism.

Sessions are stored in queue Redis. Authenticated requests validate the session and refresh its TTL, keeping active sessions alive. Rate limiting uses shared Redis counters across API instances. NestJS Throttler applies a fixed window of 4 requests per 5 seconds and uses client IP by default; excess requests return 429 with `Retry-After`. We chose the fixed window for its simple, inexpensive counter; a brief burst across a window boundary is acceptable for this endpoint.

#### Queue retry and scheduler demo

With Infisical, start Docker services so the API worker and its existing garbage-collection scheduler are running. For a run without Infisical, use the commands in `Grading` above.

```bash
pnpm infisical docker compose up -d --wait
```

Run the demo from the host:

```bash
pnpm demo:queue
```

The demo reads `maxmemory-policy` from queue Redis, adds the same job twice with one stable `jobId`, and confirms there is one queued job. The consumer intentionally fails this marked demo job twice; BullMQ retries it and the third attempt succeeds. The marked job exits before the garbage-collection code, so it does not delete document files or rows. The demo also counts configured schedulers and observes two completed scheduler runs, which takes a little over two minutes with the current 60-second interval.

#### Measured demo results

These are results from the local Docker stack on 2026-11-05. The API was published on port 3000, cache Redis on 6380, and queue Redis on 6381. The demo commands finished with exit code 0.

`pnpm demo:cache`:

```text
cache-lru=1
cache-maxmemory=1
warmed=50
ttl-distinct=47
concurrent=20
db-calls=1
db-calls-warm=0
```

`pnpm demo:session`:

```text
requests=3
sessions=1
in-redis=1
ttl-renewed=1
```

Run the demo:

```bash
pnpm infisical pnpm exec tsx scripts/realtime-demo.mjs
pnpm infisical pnpm exec tsx scripts/realtime-demo.mjs --same-room
```

`pnpm demo:ratelimit`:

```text
instances=2
limit=4
requests=20
allowed=4
blocked=16
status=429
retry-after=1
```

`pnpm demo:queue`:

```text
queue-noeviction=1
attempts=3
completed=1
added=2
queued=1
schedulers=1
scheduled-runs=2
```

Scheduler count can be greater than one if more schedulers are registered on the queue. The demo exits with an error status if a required retry, de-duplication, Redis policy, or scheduler check fails.

## Async Events with RabbitMQ

The demos publish to the existing work queue and observe the API consumer through RabbitMQ queue statistics and job records. The API consumer stays enabled; the demos do not start a second consumer or purge the queues.

```bash
pnpm docker:start:dev
```

In a second terminal, run each demo. The package commands execute the scripts inside the API container through Infisical, where the database secret file and Docker service addresses are available:

```bash
pnpm demo:publish
pnpm demo:dlq
pnpm demo:duplicate
```

Expected results:

```text
demo:publish
published=5
delivered=5
effect=5
acked=5
dlq=0
prefetch=4

demo:dlq
rejected=1
work=0
dlq=1
dlq-reason=rejected
effect=0

demo:duplicate
deliveries=2
effect=1
skipped=1
```

`prefetch=4` limits the number of unacknowledged messages. Each job has two 5-second stages, and the workflow checks its state every 6 seconds: up to 22 seconds per job, or about 88 seconds for four concurrent messages.

RabbitMQ provides at-least-once delivery: if an ack is lost, a message may be delivered again. Processing must therefore be idempotent. The duplicate demo publishes the same event twice and checks that the job completes once and redelivery does not create a second effect.

## Authentication and Authorization

| Variable               | Source       | Purpose                                                      |
| ---------------------- | ------------ | ------------------------------------------------------------ |
| `JWT_PRIVATE_KEY`      | Secret store | ES256 P-256 signing key, PEM or base64-encoded PEM           |
| `JWT_PUBLIC_KEY`       | Secret store | Matching public key used to validate the configured key pair |
| `REFRESH_TOKEN_PEPPER` | Environment  | HMAC key for refresh-token identifiers                       |

The API requires a matching ES256 key pair and sets a five-minute access-token lifetime. Generate separate keys for development and production and store them in the corresponding secret-store environments. The current implementation uses one key and does not yet support `kid`-based overlap during key rotation; replace keys only with a coordinated rollout that accounts for existing access tokens.

ES256 uses ECDSA with the P-256 curve and SHA-256, providing asymmetric signing with compact keys and signatures. For rotation, publish a new public key with a distinct `kid`, sign new tokens with the new private key, and keep the previous public key available until existing tokens expire. This overlap requires verification to select the public key by `kid`; it is not implemented yet.

| Environment | Public key SHA-256 fingerprint (DER SPKI)                          |
| ----------- | ------------------------------------------------------------------ |
| Development | `5d0e3c77b0ed787845ba44d9cc25d38319eed0139b6e0ed79a33f223b6defbf1` |
| Production  | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

Sign-out revokes the refresh-token family; access-token authentication checks the associated PostgreSQL session family on each request.

The API uses `@nestjs/authentication` for bearer-token authentication. `AuthenticationGuard` is registered globally in `AppModule`. `JwtAuth`, registered in `AuthenticationRegistry`, verifies the access JWT, checks its `sid` against the PostgreSQL session-family record, and loads the current user. Authenticated requests expose that user through `request.user` and `@CurrentUser()`.

### Sign-up, sign-in, refresh, and sign-out

`POST /auth/sign-up` and `POST /auth/sign-in` return a short-lived access JWT and an opaque refresh token. PostgreSQL stores an HMAC of the library's token identifier. Each sign-in starts a token family; refresh rotates the single-use token while keeping the new token in the same family. The family record tracks the user, `sid`, revocation time and absolute expiration.

Refresh rotation runs the library's store calls in one PostgreSQL transaction. A family row lock serializes concurrent refresh and sign-out operations, and reusing a spent refresh token commits family revocation before returning an error. `POST /auth/sign-out` requires both a refresh token and its family's bearer access token. It verifies the access signature and claims, then atomically revokes the family and adds the access token's `jti` to a PostgreSQL denylist until its `exp`. Expired denylist records are removed periodically. Authentication checks both the denylist and family state; the latter also invalidates other access tokens from that family.

### Role and document access

Users have one `Role` value (`customer` or `admin`). `@Roles(Role.Admin)` marks routes that require the admin role, and the global `RolesGuard` checks the authenticated user's current role. For example, `GET /users` is admin-only. The authenticated user is reloaded on each request, so a role change takes effect on the next request. `GET /files/:id` loads the document owner and returns `403` for another user's document.

### Running the demos

Start the development stack first so the API, PostgreSQL, and Redis are available:

```bash
pnpm docker:start:dev
```

Run the scripts from the repository root:

```bash
pnpm demo:auth
pnpm demo:reuse
pnpm demo:rbac
```

The auth demo checks sign-in, access-token requirements, refresh, and sign-out. The RBAC demo checks anonymous access, document ownership, the admin-only users route, and rejection of a token with a modified payload and unchanged signature. The reuse demo submits an already-used refresh token and then checks that its successor is rejected.

## Files

### Storage configuration

The API uses the private AWS S3 bucket `test-generator-6c6190a1-ba65-46d3` in `eu-north-1`. Public example assets are fetched and cached by the Dockerized NGINX S3 gateway; anonymous direct S3 reads remain forbidden.

| Variable             | Purpose                                                                          | Source                                                     |
| -------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `AWS_REGION`         | S3 region (`eu-north-1` for the configured bucket)                               | Infisical `dev` environment                                |
| `STORAGE_BUCKET`     | S3 bucket name                                                                   | Infisical `dev` environment                                |
| `STORAGE_ACCESS_KEY` | Access key used by the API and gateway                                           | Infisical `dev` environment; never commit the value        |
| `STORAGE_SECRET_KEY` | Secret key used by the API and gateway                                           | Infisical `dev` environment; never commit the value        |
| `STORAGE_ENDPOINT`   | Optional endpoint for an S3-compatible service; unset for AWS S3                 | Infisical `dev` environment or grader-provided environment |
| `CDN_PORT`           | Host port mapped to the gateway's container port `80`                            | Infisical `dev` environment / Compose configuration        |
| `CDN_HOST`           | `127.0.0.1` for the host-run CDN demo; `cdn` for container-to-container requests | Demo command / Compose configuration                       |

Presigned upload URLs expire after 300 seconds: enough time for a client upload while limiting exposure if a URL leaks. The expiry demo uses a one-second URL. Multipart starts at 5 MiB; part size is `max(5 MiB, ceil(file size / 10,000))` to respect S3's 10,000-part limit and minimum non-final part size. The final part may be smaller.

### CDN and cache policy

The edge is the `ghcr.io/nginx/nginx-s3-gateway/nginx-oss-s3-gateway` container. It reads the private origin with server-side credentials and returns cache status in `X-Cache-Status`.

Public assets use content-versioned keys such as `examples/md_sample.<content-digest>.md`; changed content gets a new key and URL, so deployment needs no invalidation. Set this S3 object metadata:

```text
Cache-Control: public, max-age=31536000, immutable
```

The gateway's IAM identity needs `s3:GetObject` only for `arn:aws:s3:::test-generator-6c6190a1-ba65-46d3/examples/*`. Keep S3 Block Public Access enabled.

For a CloudFront deployment, use OAC and restrict this bucket policy to the distribution's ARN. Replace `<DISTRIBUTION_ID>`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontOACReadPublicAssets",
      "Effect": "Allow",
      "Principal": { "Service": "cloudfront.amazonaws.com" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::test-generator-6c6190a1-ba65-46d3/examples/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::674918147932:distribution/<DISTRIBUTION_ID>"
        }
      }
    }
  ]
}
```

### Demo results

```text
demo:upload
intent=200
key-from-server=1
api-alive=0
put-offline=200
commit=200
commit-without-bytes=200
commit-without-bytes-item-rejected=1
tampered=403
expired=403

demo:multipart
head-before-complete=true
resumed-parts=1
complete=200
file-match=1
multipart-completed=1

demo:cdn
direct=403
edge-miss=MISS
edge-miss-status=200
edge-hit=HIT
edge-hit-status=200
cache-hit=1
new-name=1
new-url=1
content-changed=1
```

Bulk commit returns HTTP `200` for the request and reports a missing object as an item-level failure. Therefore the upload demo prints `commit-without-bytes=200` and `commit-without-bytes-item-rejected=1` instead of expecting a request-level `4xx`.

The multipart demo reports a failed commit before all parts are uploaded and a completed status after the remaining part is sent. The CDN demo compares the configured object names and returned response bodies.

### Local object storage

The development Compose override runs MinIO and creates the bucket automatically. Start the development stack as usual with `docker compose up --build`. MinIO stores its data in the `minio_data` volume. The S3 API is available at `http://localhost:9000` and the console at `http://localhost:9001` (default credentials: `minio-secret` / `minio-secret`). Set `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, and `STORAGE_BUCKET` in the Compose environment to customize them.

The containerized API uses `http://minio:9000` for S3 operations and signs upload URLs for `http://localhost:9000`; use those URLs from the host. For an API running on the host, use the `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_ENDPOINT`, and storage credentials shown in `.env.example`. When using Infisical for a host-run API, configure those values in its dev environment. Production continues to use its configured S3 endpoint and credentials.

### Generation job status

`POST /tests` returns a job ID and a `Location` header pointing to
`GET /generation-jobs/:id`. The authenticated owner can use that endpoint to
retrieve the current status, progress, requested question count, and resulting
`testId` (or `null` until a test is available).

`GET /tests/:id/events` streams the same status as named `test.status` SSE
messages. It sends the current database state on connection and closes after
sending `done` or `failed`. Reconnecting always starts with the latest state;
individual past events are not guaranteed to be replayed. Live notifications
are currently in memory and only reach clients connected to the API instance
processing the job. For multiple instances, shared messaging is needed; the
status endpoint remains available independently of the event stream.

### PDF parsing

PDF text is extracted locally with PDF.js. OCR is disabled, so text in images
and scanned pages is skipped. A PDF with no extractable text fails with an
error. Complex tables and reading order should be checked against the original
document. Other supported formats continue through Docling without an OCR retry.

### Selecting material for a test

After a file has finished parsing, call `GET /test-materials/{documentId}/sections` to list its Markdown headings. The response contains `documentId` and `sections`, where each section has an `id`, `title`, and heading `level`. IDs refer to the current parsed content and become invalid when it changes. A document without Markdown headings returns an empty list.

`POST /tests` accepts the existing `files`, `questionType`, and `questionCount` fields and two optional fields:

```json
{
  "files": ["f3a3e610-24b4-48b2-95ce-725446e8c177"],
  "questionType": "multiple-choice",
  "questionCount": 10,
  "focus": "OSPF",
  "sections": [
    {
      "documentId": "f3a3e610-24b4-48b2-95ce-725446e8c177",
      "sectionIds": ["section-id-from-response"]
    }
  ]
}
```

Selected parent sections include their subsections. Documents without an entry in `sections` remain fully included. The focus is used to choose matching text excerpts and is also supplied to the generator. This first version uses literal word matching, so synonyms and different word forms may not match. If no text matches, or section IDs are invalid, the request returns 422. Files must belong to the user and have completed parsing before test creation, otherwise the request returns 409. No AI call is needed to list sections or select excerpts.

### Test materials

Parsing saves a versioned section index with the document text. Poll
`GET /test-materials/:documentId/sections` until its `status` is `ready`;
`processing`, `failed`, and `needs_index` are distinct states. For an older
parsed document with `needs_index`, call `POST /test-materials/:documentId/reindex`
as its owner. PDF reindexing reads the stored file once and checks that the
extracted text matches the stored version. It does not run automatically at
API startup. Apply migrations with `pnpm migrate` before starting this version.

Create a test using IDs from the current response:

```json
{
  "files": ["DOCUMENT_UUID"],
  "questionType": "multiple-choice",
  "questionCount": 10,
  "focus": "складні питання",
  "sections": [{ "documentId": "DOCUMENT_UUID", "sectionIds": ["SECTION_ID"] }]
}
```

`POST /tests` requires the `X-Idempotency-Key` header. Omitting `sections`
selects an overview. The demo at `scripts/demo/parser/test.ts` waits for
readiness and selects the OSI subsection in `large.pdf`; it creates an unpublished
job by default. Set `RUN_AI=true` to publish it for generation.
