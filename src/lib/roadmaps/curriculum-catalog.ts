import type { RoadmapResourceDto } from "@/lib/roadmaps/types";
import { getRelatedSkills, resolveCanonicalSkill } from "@/lib/skills-dictionary";

export interface SkillCurriculumTemplate {
  skillName: string;
  title: string;
  description: string;
  suggestedProject: string;
  estimatedHours: number;
  resources: RoadmapResourceDto[];
}

export interface BridgeCurriculumTemplate {
  fromSkill: string;
  toSkill: string;
  title: string;
  description: string;
  suggestedProject: string;
  estimatedHours: number;
  resources: RoadmapResourceDto[];
}

export interface ResolvedCurriculumModule {
  skillName: string;
  title: string;
  description: string;
  bridgeFromSkill: string | null;
  suggestedProject: string;
  estimatedHours: number;
  resources: RoadmapResourceDto[];
}

const SKILL_CURRICULUM_CATALOG: Record<string, SkillCurriculumTemplate> = {
  PostgreSQL: {
    skillName: "PostgreSQL",
    title: "Master PostgreSQL Modeling, Indexing & Query Plans",
    description:
      "Learn normalized relational schemas, ACID isolation levels, B-tree/GIN/partial indexes, CTEs, window functions, and EXPLAIN ANALYZE optimization for high-throughput backends.",
    suggestedProject:
      "Design a multi-tenant ledger and order-tracking schema with composite indexes, transactional transfers (SELECT FOR UPDATE), and benchmarked EXPLAIN ANALYZE query tuning.",
    estimatedHours: 12,
    resources: [
      {
        title: "PostgreSQL Official Documentation",
        url: "https://www.postgresql.org/docs/current/",
        type: "docs",
      },
      {
        title: "Use The Index, Luke — SQL Indexing Guide",
        url: "https://use-the-index-luke.com/",
        type: "guide",
      },
      {
        title: "PostgreSQL Exercises (pgexercises)",
        url: "https://pgexercises.com/",
        type: "practice",
      },
    ],
  },
  TypeScript: {
    skillName: "TypeScript",
    title: "TypeScript Strict Typing, Generics & Runtime Validation",
    description:
      "Master strict compiler flags, discriminated unions, generics, utility types, narrowing, and schema-first API typing across Node.js and React apps.",
    suggestedProject:
      "Build a type-safe REST/RPC client and server validation layer using discriminated unions, branded IDs, and generic error handlers with zero `any` types.",
    estimatedHours: 10,
    resources: [
      {
        title: "TypeScript Handbook",
        url: "https://www.typescriptlang.org/docs/handbook/intro.html",
        type: "docs",
      },
      {
        title: "TypeScript Deep Dive",
        url: "https://basarat.gitbook.io/typescript/",
        type: "guide",
      },
      {
        title: "Type Challenges Practice",
        url: "https://github.com/type-challenges/type-challenges",
        type: "practice",
      },
    ],
  },
  "Node.js": {
    skillName: "Node.js",
    title: "Node.js Event Loop, Streams & Production Services",
    description:
      "Understand libuv event loop phases, non-blocking I/O, streams and backpressure, worker threads, graceful shutdown, structured logging, and memory profiling.",
    suggestedProject:
      "Create a streaming CSV/NDJSON ingestion pipeline with backpressure handling, circuit-breaker retries, health checks, and graceful SIGTERM shutdown.",
    estimatedHours: 12,
    resources: [
      {
        title: "Node.js Official Documentation",
        url: "https://nodejs.org/docs/latest/api/",
        type: "docs",
      },
      {
        title: "Node.js Event Loop & Timers Guide",
        url: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
        type: "guide",
      },
      {
        title: "Node.js Best Practices Repository",
        url: "https://github.com/goldbergyoni/nodebestpractices",
        type: "practice",
      },
    ],
  },
  React: {
    skillName: "React",
    title: "React Rendering Lifecycle, Hooks & State Architecture",
    description:
      "Strengthen mental models of reconciliation, concurrent rendering, custom hooks, optimistic UI updates, accessibility, and performance profiling.",
    suggestedProject:
      "Build a filterable job board interface with debounced URL-synced filters, optimistic bookmarking, keyboard navigation, and React Profiler verification.",
    estimatedHours: 12,
    resources: [
      {
        title: "React Official Documentation",
        url: "https://react.dev/learn",
        type: "docs",
      },
      {
        title: "React Reference: Hooks & APIs",
        url: "https://react.dev/reference/react",
        type: "guide",
      },
      {
        title: "React Patterns & Interactive Sandboxes",
        url: "https://react.dev/learn/thinking-in-react",
        type: "practice",
      },
    ],
  },
  "Next.js": {
    skillName: "Next.js",
    title: "Next.js App Router, Server Components & Caching",
    description:
      "Master React Server Components, streaming Suspense boundaries, Route Handlers, middleware auth guards, and cache invalidation strategies.",
    suggestedProject:
      "Implement a full-stack dashboard with RSC data fetching, Suspense loading skeletons, protected API route handlers, and optimistic client mutations.",
    estimatedHours: 10,
    resources: [
      {
        title: "Next.js App Router Docs",
        url: "https://nextjs.org/docs/app",
        type: "docs",
      },
      {
        title: "Next.js Foundations Course",
        url: "https://nextjs.org/learn",
        type: "guide",
      },
      {
        title: "Next.js Caching & Rendering Guide",
        url: "https://nextjs.org/docs/app/building-your-application/caching",
        type: "practice",
      },
    ],
  },
  Docker: {
    skillName: "Docker",
    title: "Docker Multi-Stage Builds, Compose & Container Hardening",
    description:
      "Learn layer caching, minimal multi-stage Dockerfiles, non-root users, healthchecks, networking, and multi-service local stacks with Docker Compose.",
    suggestedProject:
      "Containerize a Next.js + PostgreSQL + Redis service using a slim multi-stage Dockerfile, non-root user, Compose healthchecks, and <150MB production image.",
    estimatedHours: 8,
    resources: [
      {
        title: "Docker Official Documentation",
        url: "https://docs.docker.com/get-started/",
        type: "docs",
      },
      {
        title: "Dockerfile Best Practices",
        url: "https://docs.docker.com/build/building/best-practices/",
        type: "guide",
      },
      {
        title: "Play with Docker Labs",
        url: "https://labs.play-with-docker.com/",
        type: "practice",
      },
    ],
  },
  Kubernetes: {
    skillName: "Kubernetes",
    title: "Kubernetes Pods, Deployments, Ingress & Autoscaling",
    description:
      "Understand control plane primitives, Deployments, Services, Ingress, ConfigMaps/Secrets, liveness/readiness probes, HPA autoscaling, and rolling updates.",
    suggestedProject:
      "Deploy a 2-tier API + PostgreSQL stack onto a local kind/minikube cluster with readiness probes, ConfigMaps, HPA CPU scaling, and zero-downtime rollout.",
    estimatedHours: 14,
    resources: [
      {
        title: "Kubernetes Official Documentation",
        url: "https://kubernetes.io/docs/home/",
        type: "docs",
      },
      {
        title: "Kubernetes Basics Interactive Tutorial",
        url: "https://kubernetes.io/docs/tutorials/kubernetes-basics/",
        type: "guide",
      },
      {
        title: "KillerCoda Kubernetes Scenarios",
        url: "https://killercoda.com/areas/kubernetes",
        type: "practice",
      },
    ],
  },
  AWS: {
    skillName: "AWS",
    title: "AWS Core Compute, IAM, Storage & Serverless Patterns",
    description:
      "Master IAM least-privilege policies, VPC subnets/security groups, S3 presigned URLs, RDS, ECS/Lambda, SQS/SNS, and CloudWatch alarms.",
    suggestedProject:
      "Architect an event-driven file-processing workflow using S3 presigned uploads, SQS queues, a containerized worker/Lambda, and least-privilege IAM roles.",
    estimatedHours: 16,
    resources: [
      {
        title: "AWS Documentation",
        url: "https://docs.aws.amazon.com/",
        type: "docs",
      },
      {
        title: "AWS Well-Architected Framework",
        url: "https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html",
        type: "guide",
      },
      {
        title: "AWS Skill Builder Free Tier Labs",
        url: "https://explore.skillbuilder.aws/",
        type: "practice",
      },
    ],
  },
  Redis: {
    skillName: "Redis",
    title: "Redis Caching Strategies, Rate Limiting & Data Structures",
    description:
      "Apply strings, hashes, sorted sets, TTL eviction policies, cache-aside vs write-through, distributed locks, and sliding-window rate limiters.",
    suggestedProject:
      "Implement a Redis-backed sliding-window API rate limiter and cache-aside leaderboard with stampede protection and TTL jitter.",
    estimatedHours: 8,
    resources: [
      {
        title: "Redis Official Documentation",
        url: "https://redis.io/docs/latest/",
        type: "docs",
      },
      {
        title: "Redis University Free Courses",
        url: "https://university.redis.io/",
        type: "guide",
      },
      {
        title: "Try Redis Interactive CLI",
        url: "https://try.redis.io/",
        type: "practice",
      },
    ],
  },
  "Apache Kafka": {
    skillName: "Apache Kafka",
    title: "Kafka Topics, Partitions, Consumer Groups & Delivery Guarantees",
    description:
      "Master partitions, offsets, consumer group rebalancing, idempotent producers, dead-letter queues, schema evolution, and exactly-once semantics.",
    suggestedProject:
      "Build an order-events producer and idempotent consumer group with retry topics, dead-letter queue handling, and consumer lag inspection.",
    estimatedHours: 14,
    resources: [
      {
        title: "Apache Kafka Documentation",
        url: "https://kafka.apache.org/documentation/",
        type: "docs",
      },
      {
        title: "Confluent Kafka 101",
        url: "https://developer.confluent.io/courses/apache-kafka/events/",
        type: "guide",
      },
      {
        title: "Confluent Kafka Tutorials",
        url: "https://developer.confluent.io/tutorials/",
        type: "practice",
      },
    ],
  },
  GraphQL: {
    skillName: "GraphQL",
    title: "GraphQL Schema Design, Resolvers & N+1 Prevention",
    description:
      "Design type-safe GraphQL schemas, mutations, pagination connections, error unions, and DataLoader batching to eliminate N+1 database queries.",
    suggestedProject:
      "Expose a GraphQL API over a relational catalog with cursor pagination, DataLoader query batching, and depth/complexity limiting.",
    estimatedHours: 10,
    resources: [
      {
        title: "GraphQL Official Learn Guide",
        url: "https://graphql.org/learn/",
        type: "docs",
      },
      {
        title: "GraphQL Best Practices",
        url: "https://graphql.org/learn/best-practices/",
        type: "guide",
      },
      {
        title: "Apollo Odyssey Tutorials",
        url: "https://www.apollographql.com/tutorials/",
        type: "practice",
      },
    ],
  },
  Go: {
    skillName: "Go",
    title: "Go Concurrency, Interfaces & Production HTTP Services",
    description:
      "Learn idiomatic Go error handling, interfaces, goroutines, channels, `context` cancellation, table-driven tests, and net/http middleware.",
    suggestedProject:
      "Write a concurrent URL health checker and JSON API service using worker pools, `context.WithTimeout`, and table-driven unit tests.",
    estimatedHours: 14,
    resources: [
      {
        title: "Go Official Documentation",
        url: "https://go.dev/doc/",
        type: "docs",
      },
      {
        title: "Effective Go",
        url: "https://go.dev/doc/effective_go",
        type: "guide",
      },
      {
        title: "A Tour of Go",
        url: "https://go.dev/tour/welcome/1",
        type: "practice",
      },
    ],
  },
  Python: {
    skillName: "Python",
    title: "Modern Python Typing, Asyncio & Service Tooling",
    description:
      "Master type hints, dataclasses/Pydantic models, async/await concurrency, virtual environments, packaging, and pytest fixtures.",
    suggestedProject:
      "Build an async ATS feed scraper/parser CLI with `httpx`, Pydantic validation, structured logging, and mocked `pytest` integration tests.",
    estimatedHours: 10,
    resources: [
      {
        title: "Python 3 Official Documentation",
        url: "https://docs.python.org/3/",
        type: "docs",
      },
      {
        title: "Real Python Async IO Guide",
        url: "https://realpython.com/async-io-python/",
        type: "guide",
      },
      {
        title: "Exercism Python Track",
        url: "https://exercism.org/tracks/python",
        type: "practice",
      },
    ],
  },
  Java: {
    skillName: "Java",
    title: "Modern Java (17/21), Concurrency & JVM Fundamentals",
    description:
      "Master streams, records, sealed classes, CompletableFuture, ExecutorService, memory/GC basics, and JUnit 5 testing.",
    suggestedProject:
      "Implement an in-memory concurrent rate-limited task dispatcher using `CompletableFuture`, records, and JUnit 5 concurrency tests.",
    estimatedHours: 14,
    resources: [
      {
        title: "Oracle Java Documentation",
        url: "https://docs.oracle.com/en/java/",
        type: "docs",
      },
      {
        title: "Dev.java Learning Guides",
        url: "https://dev.java/learn/",
        type: "guide",
      },
      {
        title: "Exercism Java Track",
        url: "https://exercism.org/tracks/java",
        type: "practice",
      },
    ],
  },
  "Spring Boot": {
    skillName: "Spring Boot",
    title: "Spring Boot REST APIs, JPA & Production Observability",
    description:
      "Build layered Spring Boot services with Spring Web, Spring Data JPA, validation, exception advice, Actuator healthchecks, and Testcontainers.",
    suggestedProject:
      "Create a Spring Boot job-bookmarking REST service backed by PostgreSQL + Flyway migrations, Bean Validation, and MockMvc/Testcontainers tests.",
    estimatedHours: 14,
    resources: [
      {
        title: "Spring Boot Reference Docs",
        url: "https://docs.spring.io/spring-boot/index.html",
        type: "docs",
      },
      {
        title: "Spring Guides",
        url: "https://spring.io/guides",
        type: "guide",
      },
      {
        title: "Spring Initializr & REST Tutorial",
        url: "https://spring.io/guides/gs/rest-service",
        type: "practice",
      },
    ],
  },
  MongoDB: {
    skillName: "MongoDB",
    title: "MongoDB Document Modeling, Aggregation & Indexing",
    description:
      "Master embedding vs referencing, compound/multikey indexes, aggregation pipelines, schema validation, and read/write concern trade-offs.",
    suggestedProject:
      "Model an analytics event store in MongoDB with compound TTL indexes and a multi-stage aggregation pipeline for daily retention metrics.",
    estimatedHours: 10,
    resources: [
      {
        title: "MongoDB Manual",
        url: "https://www.mongodb.com/docs/manual/",
        type: "docs",
      },
      {
        title: "MongoDB Data Modeling Guide",
        url: "https://www.mongodb.com/docs/manual/data-modeling/",
        type: "guide",
      },
      {
        title: "MongoDB University Free Courses",
        url: "https://learn.mongodb.com/",
        type: "practice",
      },
    ],
  },
  "CI/CD": {
    skillName: "CI/CD",
    title: "Automated CI/CD Pipelines, Caching & Safe Rollouts",
    description:
      "Design fast lint/test/build pipelines, dependency caching, environment secrets hygiene, preview environments, and rollback-safe deployment gates.",
    suggestedProject:
      "Set up a multi-stage CI/CD pipeline with lint, unit/integration tests, artifact caching, container build, and gated staging deployment.",
    estimatedHours: 8,
    resources: [
      {
        title: "GitHub Actions Documentation",
        url: "https://docs.github.com/en/actions",
        type: "docs",
      },
      {
        title: "Continuous Delivery Guide (Martin Fowler)",
        url: "https://martinfowler.com/bliki/ContinuousDelivery.html",
        type: "guide",
      },
      {
        title: "GitHub Skills: Automate Workflows",
        url: "https://skills.github.com/",
        type: "practice",
      },
    ],
  },
  Terraform: {
    skillName: "Terraform",
    title: "Terraform Infrastructure-as-Code, State & Modules",
    description:
      "Learn HCL syntax, remote state locking, reusable modules, `plan`/`apply` workflows, drift detection, and environment workspaces.",
    suggestedProject:
      "Author modular Terraform configs to provision a VPC, object bucket, and managed Postgres instance with remote state locking and variable validation.",
    estimatedHours: 12,
    resources: [
      {
        title: "Terraform Official Docs",
        url: "https://developer.hashicorp.com/terraform/docs",
        type: "docs",
      },
      {
        title: "Terraform Tutorials",
        url: "https://developer.hashicorp.com/terraform/tutorials",
        type: "guide",
      },
      {
        title: "HashiCorp Developer Sandboxes",
        url: "https://developer.hashicorp.com/terraform/tutorials/aws-get-started",
        type: "practice",
      },
    ],
  },
  "System Design": {
    skillName: "System Design",
    title: "Distributed System Design, Caching, Sharding & Reliability",
    description:
      "Practice capacity estimation, load balancing, database partitioning, read replicas, async queues, idempotency, rate limiting, and failure modes.",
    suggestedProject:
      "Write an architecture RFC + sequence diagrams for a multi-region job notification and webhook delivery system handling 10k events/sec.",
    estimatedHours: 16,
    resources: [
      {
        title: "System Design Primer",
        url: "https://github.com/donnemartin/system-design-primer",
        type: "guide",
      },
      {
        title: "AWS Architecture Center",
        url: "https://aws.amazon.com/architecture/",
        type: "docs",
      },
      {
        title: "ByteByteGo / High Scalability Case Studies",
        url: "https://highscalability.com/",
        type: "practice",
      },
    ],
  },
  Microservices: {
    skillName: "Microservices",
    title: "Microservices Boundaries, Saga Patterns & Observability",
    description:
      "Understand domain boundaries, sync vs async messaging, outbox pattern, idempotent consumers, circuit breakers, and OpenTelemetry tracing.",
    suggestedProject:
      "Split an order/payment workflow into two services communicating via an outbox event table with idempotency keys and correlation IDs.",
    estimatedHours: 12,
    resources: [
      {
        title: "Microservices.io Patterns",
        url: "https://microservices.io/patterns/index.html",
        type: "docs",
      },
      {
        title: "Martin Fowler on Microservices",
        url: "https://martinfowler.com/articles/microservices.html",
        type: "guide",
      },
      {
        title: "OpenTelemetry Getting Started",
        url: "https://opentelemetry.io/docs/getting-started/",
        type: "practice",
      },
    ],
  },
  Vitest: {
    skillName: "Vitest",
    title: "Vitest Unit, Mocking & Fast Component Testing",
    description:
      "Master Vitest test suites, `vi.mock` / `vi.hoisted`, fake timers, snapshot hygiene, coverage thresholds, and fast ESM test execution.",
    suggestedProject:
      "Add comprehensive Vitest unit and mocked API route tests for a service module achieving >90% branch coverage on critical edge cases.",
    estimatedHours: 6,
    resources: [
      {
        title: "Vitest Official Documentation",
        url: "https://vitest.dev/guide/",
        type: "docs",
      },
      {
        title: "Vitest Mocking Guide",
        url: "https://vitest.dev/guide/mocking.html",
        type: "guide",
      },
      {
        title: "Testing Library Practices",
        url: "https://testing-library.com/docs/guiding-principles/",
        type: "practice",
      },
    ],
  },
  Playwright: {
    skillName: "Playwright",
    title: "Playwright End-to-End Browser Testing & Trace Debugging",
    description:
      "Build reliable E2E tests with web-first assertions, locator strategies, network route interception, auth state reuse, and trace viewer debugging.",
    suggestedProject:
      "Create an E2E Playwright suite covering search filtering, authenticated form submission, and mocked API error recovery in CI.",
    estimatedHours: 8,
    resources: [
      {
        title: "Playwright Official Docs",
        url: "https://playwright.dev/docs/intro",
        type: "docs",
      },
      {
        title: "Playwright Best Practices",
        url: "https://playwright.dev/docs/best-practices",
        type: "guide",
      },
      {
        title: "Playwright Trace Viewer Guide",
        url: "https://playwright.dev/docs/trace-viewer-intro",
        type: "practice",
      },
    ],
  },
  NestJS: {
    skillName: "NestJS",
    title: "NestJS Dependency Injection, Guards & Modular APIs",
    description:
      "Learn NestJS modules, DI containers, DTO validation pipes, exception filters, auth guards, and Swagger/OpenAPI integration.",
    suggestedProject:
      "Build a modular NestJS CRUD API with class-validator DTO pipes, JWT guard, custom interceptor, and Jest/Supertest e2e specs.",
    estimatedHours: 10,
    resources: [
      {
        title: "NestJS Official Documentation",
        url: "https://docs.nestjs.com/",
        type: "docs",
      },
      {
        title: "NestJS Fundamentals & Providers",
        url: "https://docs.nestjs.com/providers",
        type: "guide",
      },
      {
        title: "NestJS Testing Recipes",
        url: "https://docs.nestjs.com/fundamentals/testing",
        type: "practice",
      },
    ],
  },
  Fastify: {
    skillName: "Fastify",
    title: "Fastify Schema Validation, Plugins & Low-Overhead APIs",
    description:
      "Master Fastify's encapsulated plugin architecture, JSON Schema route validation/serialization, lifecycle hooks, and Pino logging.",
    suggestedProject:
      "Create a high-throughput Fastify REST plugin with AJV schema validation, typed routes, and `fastify.inject` integration tests.",
    estimatedHours: 8,
    resources: [
      {
        title: "Fastify Official Documentation",
        url: "https://fastify.dev/docs/latest/",
        type: "docs",
      },
      {
        title: "Fastify Plugin Guide",
        url: "https://fastify.dev/docs/latest/Guides/Plugins-Guide/",
        type: "guide",
      },
      {
        title: "Fastify Testing with inject()",
        url: "https://fastify.dev/docs/latest/Guides/Testing/",
        type: "practice",
      },
    ],
  },
  GCP: {
    skillName: "GCP",
    title: "Google Cloud Run, Cloud SQL, Pub/Sub & IAM",
    description:
      "Learn GCP resource hierarchy, IAM service accounts, Cloud Run serverless containers, Cloud SQL, GCS buckets, and Pub/Sub messaging.",
    suggestedProject:
      "Deploy a containerized API on Cloud Run connected to Cloud SQL and a Pub/Sub worker topic with least-privilege IAM service accounts.",
    estimatedHours: 14,
    resources: [
      {
        title: "Google Cloud Documentation",
        url: "https://cloud.google.com/docs",
        type: "docs",
      },
      {
        title: "Cloud Run Quickstarts",
        url: "https://cloud.google.com/run/docs/quickstarts",
        type: "guide",
      },
      {
        title: "Google Cloud Skills Boost",
        url: "https://www.cloudskillsboost.google/",
        type: "practice",
      },
    ],
  },
  Azure: {
    skillName: "Azure",
    title: "Microsoft Azure App Service, Entra ID & Messaging",
    description:
      "Master Azure Resource Groups, Managed Identities, Container Apps, Azure SQL, Blob Storage, and Service Bus queues.",
    suggestedProject:
      "Deploy a containerized microservice to Azure Container Apps reading from Azure Service Bus using Managed Identity without static secrets.",
    estimatedHours: 14,
    resources: [
      {
        title: "Microsoft Azure Documentation",
        url: "https://learn.microsoft.com/en-us/azure/",
        type: "docs",
      },
      {
        title: "Azure Architecture Center",
        url: "https://learn.microsoft.com/en-us/azure/architecture/",
        type: "guide",
      },
      {
        title: "Microsoft Learn Interactive Sandboxes",
        url: "https://learn.microsoft.com/en-us/training/azure/",
        type: "practice",
      },
    ],
  },
  MySQL: {
    skillName: "MySQL",
    title: "MySQL InnoDB Internals, Indexing & Transactions",
    description:
      "Understand InnoDB clustered primary keys, covering indexes, isolation levels, gap locks, and slow-query log analysis.",
    suggestedProject:
      "Optimize a slow reporting schema in MySQL 8 using composite covering indexes and EXPLAIN FORMAT=JSON analysis.",
    estimatedHours: 10,
    resources: [
      {
        title: "MySQL 8.0 Reference Manual",
        url: "https://dev.mysql.com/doc/refman/8.0/en/",
        type: "docs",
      },
      {
        title: "MySQL Optimization Guide",
        url: "https://dev.mysql.com/doc/refman/8.0/en/optimization.html",
        type: "guide",
      },
      {
        title: "SQLBolt Interactive Exercises",
        url: "https://sqlbolt.com/",
        type: "practice",
      },
    ],
  },
  "GitHub Actions": {
    skillName: "GitHub Actions",
    title: "GitHub Actions Workflows, Matrix Builds & OIDC Security",
    description:
      "Build reusable workflows, job matrices, dependency caching, concurrency cancellation, and OIDC cloud deployment credentials.",
    suggestedProject:
      "Author a reusable CI workflow running lint, typecheck, matrix tests, and scheduled cron ingestion with concurrency locks.",
    estimatedHours: 6,
    resources: [
      {
        title: "GitHub Actions Docs",
        url: "https://docs.github.com/en/actions",
        type: "docs",
      },
      {
        title: "Security Hardening for GitHub Actions",
        url: "https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions",
        type: "guide",
      },
      {
        title: "GitHub Skills Workflows",
        url: "https://skills.github.com/",
        type: "practice",
      },
    ],
  },
};

const BRIDGE_CURRICULUM_TEMPLATES: Record<string, BridgeCurriculumTemplate> = {
  "MongoDB->PostgreSQL": {
    fromSkill: "MongoDB",
    toSkill: "PostgreSQL",
    title: "Bridge from MongoDB to PostgreSQL Relational Modeling & ACID",
    description:
      "Translate your document modeling experience into normalized relational tables, foreign-key integrity, ACID transactions, JSONB hybrid columns, and EXPLAIN ANALYZE index tuning.",
    suggestedProject:
      "Migrate a MongoDB embedded-order schema into normalized PostgreSQL tables with JSONB metadata, foreign keys, and an indexed query benchmark.",
    estimatedHours: 7,
    resources: [
      {
        title: "PostgreSQL JSONB & Indexing Docs",
        url: "https://www.postgresql.org/docs/current/datatype-json.html",
        type: "docs",
      },
      {
        title: "PostgreSQL EXPLAIN ANALYZE Guide",
        url: "https://www.postgresql.org/docs/current/using-explain.html",
        type: "guide",
      },
      {
        title: "pgexercises Joins & Aggregates",
        url: "https://pgexercises.com/",
        type: "practice",
      },
    ],
  },
  "MySQL->PostgreSQL": {
    fromSkill: "MySQL",
    toSkill: "PostgreSQL",
    title: "Bridge from MySQL to PostgreSQL MVCC, JSONB & Window Functions",
    description:
      "Map MySQL InnoDB knowledge to PostgreSQL MVCC, partial/GIN indexes, CTEs, RETURNING clauses, and Postgres-specific locking behavior.",
    suggestedProject:
      "Port a MySQL CRUD service to PostgreSQL using partial indexes, `INSERT ... ON CONFLICT`, and `EXPLAIN (ANALYZE, BUFFERS)` verification.",
    estimatedHours: 5,
    resources: [
      {
        title: "PostgreSQL Official Docs",
        url: "https://www.postgresql.org/docs/current/",
        type: "docs",
      },
      {
        title: "PostgreSQL vs MySQL Differences Wiki",
        url: "https://wiki.postgresql.org/wiki/Things_to_find_out_about_when_moving_from_MySQL_to_PostgreSQL",
        type: "guide",
      },
      {
        title: "pgexercises Practice",
        url: "https://pgexercises.com/",
        type: "practice",
      },
    ],
  },
  "Express->NestJS": {
    fromSkill: "Express",
    toSkill: "NestJS",
    title: "Bridge from Express to NestJS Modules, DI & Pipes",
    description:
      "Leverage your Express middleware experience to adopt NestJS dependency injection, decorators, DTO validation pipes, guards, and modular domain boundaries.",
    suggestedProject:
      "Refactor an Express REST router into NestJS feature modules with injectable services, `ValidationPipe`, and role guards.",
    estimatedHours: 6,
    resources: [
      {
        title: "NestJS First Steps & Controllers",
        url: "https://docs.nestjs.com/controllers",
        type: "docs",
      },
      {
        title: "NestJS Validation & Pipes",
        url: "https://docs.nestjs.com/pipes",
        type: "guide",
      },
      {
        title: "NestJS Testing Guide",
        url: "https://docs.nestjs.com/fundamentals/testing",
        type: "practice",
      },
    ],
  },
  "Express->Fastify": {
    fromSkill: "Express",
    toSkill: "Fastify",
    title: "Bridge from Express Middleware to Fastify Plugins & Schemas",
    description:
      "Translate Express middleware chains into Fastify's encapsulated plugin system, async hooks, and high-speed JSON Schema validation/serialization.",
    suggestedProject:
      "Migrate an Express API route group to Fastify plugins with JSON Schema validation and `fastify.inject` tests.",
    estimatedHours: 5,
    resources: [
      {
        title: "Fastify Getting Started",
        url: "https://fastify.dev/docs/latest/Guides/Getting-Started/",
        type: "docs",
      },
      {
        title: "Fastify Encapsulation & Plugins",
        url: "https://fastify.dev/docs/latest/Reference/Encapsulation/",
        type: "guide",
      },
      {
        title: "Fastify Testing Guide",
        url: "https://fastify.dev/docs/latest/Guides/Testing/",
        type: "practice",
      },
    ],
  },
  "Docker->Kubernetes": {
    fromSkill: "Docker",
    toSkill: "Kubernetes",
    title: "Bridge from Docker Containers to Kubernetes Orchestration",
    description:
      "Build directly on your Docker image and Compose skills to master Kubernetes Pods, Deployments, Services, Ingress, ConfigMaps, health probes, and HPA scaling.",
    suggestedProject:
      "Convert a multi-service `docker-compose.yml` into Kubernetes Deployment/Service/ConfigMap manifests with readiness probes on a local `kind` cluster.",
    estimatedHours: 8,
    resources: [
      {
        title: "Kubernetes for Docker Compose Users",
        url: "https://kubernetes.io/docs/tasks/configure-pod-container/translate-compose-kubernetes/",
        type: "docs",
      },
      {
        title: "Kubernetes Deployments & Services",
        url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",
        type: "guide",
      },
      {
        title: "KillerCoda Kubernetes Scenarios",
        url: "https://killercoda.com/areas/kubernetes",
        type: "practice",
      },
    ],
  },
  "AWS->GCP": {
    fromSkill: "AWS",
    toSkill: "GCP",
    title: "Bridge from AWS to Google Cloud Platform Equivalents",
    description:
      "Map your AWS mental model (IAM, ECS/Lambda, S3, RDS, SQS) to GCP equivalents (Service Accounts, Cloud Run, GCS, Cloud SQL, Pub/Sub) and project-level IAM.",
    suggestedProject:
      "Port an AWS S3 + SQS + Lambda worker pattern to GCS + Pub/Sub + Cloud Run with Terraform or gcloud CLI.",
    estimatedHours: 8,
    resources: [
      {
        title: "GCP for AWS Professionals",
        url: "https://cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison",
        type: "docs",
      },
      {
        title: "Cloud Run Documentation",
        url: "https://cloud.google.com/run/docs",
        type: "guide",
      },
      {
        title: "Google Cloud Skills Boost",
        url: "https://www.cloudskillsboost.google/",
        type: "practice",
      },
    ],
  },
  "AWS->Azure": {
    fromSkill: "AWS",
    toSkill: "Azure",
    title: "Bridge from AWS to Microsoft Azure Cloud Services",
    description:
      "Map AWS IAM, S3, ECS, and SQS concepts to Azure Managed Identities, Blob Storage, Container Apps, and Azure Service Bus.",
    suggestedProject:
      "Replicate an AWS queue-worker architecture using Azure Container Apps, Azure Service Bus, and Managed Identity.",
    estimatedHours: 8,
    resources: [
      {
        title: "AWS to Azure Services Comparison",
        url: "https://learn.microsoft.com/en-us/azure/architecture/aws-professional/services",
        type: "docs",
      },
      {
        title: "Azure Container Apps Overview",
        url: "https://learn.microsoft.com/en-us/azure/container-apps/overview",
        type: "guide",
      },
      {
        title: "Microsoft Learn Azure Labs",
        url: "https://learn.microsoft.com/en-us/training/azure/",
        type: "practice",
      },
    ],
  },
  "GCP->AWS": {
    fromSkill: "GCP",
    toSkill: "AWS",
    title: "Bridge from GCP to AWS IAM, ECS/Lambda & Eventing",
    description:
      "Translate GCP Cloud Run, Service Accounts, GCS, and Pub/Sub patterns to AWS ECS/Lambda, IAM roles/policies, S3, and SQS/SNS.",
    suggestedProject:
      "Implement a Cloud Run + Pub/Sub style webhook processor using AWS S3, SQS, and least-privilege IAM roles.",
    estimatedHours: 9,
    resources: [
      {
        title: "AWS Core Services Documentation",
        url: "https://docs.aws.amazon.com/",
        type: "docs",
      },
      {
        title: "IAM Best Practices",
        url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html",
        type: "guide",
      },
      {
        title: "AWS Skill Builder",
        url: "https://explore.skillbuilder.aws/",
        type: "practice",
      },
    ],
  },
  "Azure->AWS": {
    fromSkill: "Azure",
    toSkill: "AWS",
    title: "Bridge from Azure to AWS Compute, Storage & IAM",
    description:
      "Map Azure Resource Groups, Managed Identities, Blob Storage, and Service Bus to AWS Accounts/VPCs, IAM Roles, S3, and SQS/SNS.",
    suggestedProject:
      "Build a presigned S3 upload + SQS consumer pipeline applying least-privilege IAM role assumptions.",
    estimatedHours: 9,
    resources: [
      {
        title: "AWS Documentation",
        url: "https://docs.aws.amazon.com/",
        type: "docs",
      },
      {
        title: "AWS Well-Architected Framework",
        url: "https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html",
        type: "guide",
      },
      {
        title: "AWS Skill Builder",
        url: "https://explore.skillbuilder.aws/",
        type: "practice",
      },
    ],
  },
  "Jest->Vitest": {
    fromSkill: "Jest",
    toSkill: "Vitest",
    title: "Bridge from Jest to Vitest Native ESM & Fast Mocking",
    description:
      "Apply your Jest `describe`/`expect`/`jest.fn()` experience directly to Vitest's native ESM runner, `vi.hoisted`, workspace configs, and fast watch mode.",
    suggestedProject:
      "Migrate a Jest + ts-jest test suite to Vitest with `vi.hoisted` module mocks and coverage reporting.",
    estimatedHours: 4,
    resources: [
      {
        title: "Vitest Migration Guide from Jest",
        url: "https://vitest.dev/guide/migration.html#jest",
        type: "docs",
      },
      {
        title: "Vitest Mocking API",
        url: "https://vitest.dev/guide/mocking.html",
        type: "guide",
      },
      {
        title: "Vitest Comparisons & Examples",
        url: "https://vitest.dev/guide/comparisons.html",
        type: "practice",
      },
    ],
  },
  "JavaScript->TypeScript": {
    fromSkill: "JavaScript",
    toSkill: "TypeScript",
    title: "Bridge from JavaScript to Strict TypeScript & Inference",
    description:
      "Turn existing JavaScript fluency into strict TypeScript mastery: type inference, narrowing, generics, union modeling, and incremental JS-to-TS migration.",
    suggestedProject:
      "Convert an existing JavaScript utility/API module to `strict: true` TypeScript with discriminated union error responses.",
    estimatedHours: 6,
    resources: [
      {
        title: "TypeScript for JS Programmers",
        url: "https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html",
        type: "docs",
      },
      {
        title: "Migrating from JavaScript",
        url: "https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html",
        type: "guide",
      },
      {
        title: "TypeScript Playground",
        url: "https://www.typescriptlang.org/play",
        type: "practice",
      },
    ],
  },
  "React->Next.js": {
    fromSkill: "React",
    toSkill: "Next.js",
    title: "Bridge from React SPAs to Next.js App Router & RSC",
    description:
      "Extend React component and hook skills into Server Components, file-based routing, streaming Suspense, Server Actions, and edge/node route handlers.",
    suggestedProject:
      "Convert a client-rendered React data table into a Next.js App Router page with RSC initial data load and Suspense skeletons.",
    estimatedHours: 6,
    resources: [
      {
        title: "Next.js React Essentials",
        url: "https://nextjs.org/docs/app/getting-started/server-and-client-components",
        type: "docs",
      },
      {
        title: "Next.js App Router Learn Course",
        url: "https://nextjs.org/learn",
        type: "guide",
      },
      {
        title: "Next.js Route Handlers Guide",
        url: "https://nextjs.org/docs/app/building-your-application/routing/route-handlers",
        type: "practice",
      },
    ],
  },
  "Cypress->Playwright": {
    fromSkill: "Cypress",
    toSkill: "Playwright",
    title: "Bridge from Cypress to Playwright Multi-Tab & Trace Testing",
    description:
      "Translate Cypress E2E patterns into Playwright's async/await auto-waiting locators, cross-browser workers, storageState auth, and trace debugging.",
    suggestedProject:
      "Port a Cypress authentication + CRUD E2E flow to Playwright with parallel workers and HTML trace artifacts.",
    estimatedHours: 5,
    resources: [
      {
        title: "Playwright Locators & Assertions",
        url: "https://playwright.dev/docs/locators",
        type: "docs",
      },
      {
        title: "Playwright Authentication Reuse",
        url: "https://playwright.dev/docs/auth",
        type: "guide",
      },
      {
        title: "Playwright Best Practices",
        url: "https://playwright.dev/docs/best-practices",
        type: "practice",
      },
    ],
  },
  "Selenium->Playwright": {
    fromSkill: "Selenium",
    toSkill: "Playwright",
    title: "Bridge from Selenium WebDriver to Playwright Auto-Waiting",
    description:
      "Replace brittle explicit sleeps and WebDriver selectors with Playwright's web-first assertions, semantic role locators, and network mocking.",
    suggestedProject:
      "Rewrite a flaky Selenium form/table test suite in Playwright using `getByRole` locators and `page.route` API stubbing.",
    estimatedHours: 5,
    resources: [
      {
        title: "Playwright Intro & Web-First Assertions",
        url: "https://playwright.dev/docs/test-assertions",
        type: "docs",
      },
      {
        title: "Playwright Network Interception",
        url: "https://playwright.dev/docs/network",
        type: "guide",
      },
      {
        title: "Playwright Trace Viewer",
        url: "https://playwright.dev/docs/trace-viewer-intro",
        type: "practice",
      },
    ],
  },
  "Jenkins->GitHub Actions": {
    fromSkill: "Jenkins",
    toSkill: "GitHub Actions",
    title: "Bridge from Jenkinsfiles to Declarative GitHub Actions",
    description:
      "Map Jenkins stages, agents, and credentials to GitHub Actions YAML jobs, reusable workflows, action caching, and OIDC environment secrets.",
    suggestedProject:
      "Translate a declarative Jenkinsfile (lint, test, Docker build) into a cached GitHub Actions workflow with PR checks.",
    estimatedHours: 4,
    resources: [
      {
        title: "Migrating from Jenkins to GitHub Actions",
        url: "https://docs.github.com/en/actions/migrating-to-github-actions/manual-migrations/migrating-from-jenkins-to-github-actions",
        type: "docs",
      },
      {
        title: "Workflow Syntax Reference",
        url: "https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions",
        type: "guide",
      },
      {
        title: "GitHub Skills CI Labs",
        url: "https://skills.github.com/",
        type: "practice",
      },
    ],
  },
};

function canonicalizeSkillName(rawSkill: string): string {
  const resolved = resolveCanonicalSkill(rawSkill);
  return resolved?.name ?? rawSkill.trim();
}

function buildFallbackCurriculum(
  canonicalSkill: string,
  bridgeFromSkill: string | null,
): ResolvedCurriculumModule {
  const encodedQuery = encodeURIComponent(`${canonicalSkill} official documentation`);
  const encodedGuideQuery = encodeURIComponent(`${canonicalSkill} production best practices guide`);

  if (bridgeFromSkill) {
    return {
      skillName: canonicalSkill,
      title: `Bridge from ${bridgeFromSkill} to ${canonicalSkill}`,
      description: `Transfer your existing ${bridgeFromSkill} concepts into ${canonicalSkill}: map core abstractions, idiomatic patterns, configuration differences, and common production pitfalls.`,
      bridgeFromSkill,
      suggestedProject: `Re-implement a familiar ${bridgeFromSkill} feature or service module using ${canonicalSkill}, documenting key trade-offs and adding integration tests.`,
      estimatedHours: 6,
      resources: [
        {
          title: `${canonicalSkill} Official Documentation Search`,
          url: `https://duckduckgo.com/?q=${encodedQuery}`,
          type: "docs",
        },
        {
          title: `${bridgeFromSkill} to ${canonicalSkill} Migration Guide`,
          url: `https://duckduckgo.com/?q=${encodeURIComponent(`${bridgeFromSkill} vs ${canonicalSkill} migration guide`)}`,
          type: "guide",
        },
        {
          title: `${canonicalSkill} Hands-On Practice`,
          url: `https://github.com/search?q=${encodeURIComponent(canonicalSkill)}&type=repositories`,
          type: "practice",
        },
      ],
    };
  }

  return {
    skillName: canonicalSkill,
    title: `Build Production Fluency in ${canonicalSkill}`,
    description: `Cover core primitives, idiomatic usage, error handling, testing, and performance patterns for ${canonicalSkill} in real-world engineering teams.`,
    bridgeFromSkill: null,
    suggestedProject: `Build a small, well-tested prototype integrating ${canonicalSkill} with clear documentation, automated tests, and realistic edge-case handling.`,
    estimatedHours: 8,
    resources: [
      {
        title: `${canonicalSkill} Official Documentation`,
        url: `https://duckduckgo.com/?q=${encodedQuery}`,
        type: "docs",
      },
      {
        title: `${canonicalSkill} Engineering Guide`,
        url: `https://duckduckgo.com/?q=${encodedGuideQuery}`,
        type: "guide",
      },
      {
        title: `${canonicalSkill} Open-Source Practice`,
        url: `https://github.com/search?q=${encodeURIComponent(canonicalSkill)}&type=repositories`,
        type: "practice",
      },
    ],
  };
}

/**
 * Resolve a deterministic curriculum module for a target skill, automatically
 * selecting a transferable bridge module when `bridgeFromSkill` is provided
 * or detected from `resumeSkillNames`.
 */
export function resolveCurriculumForSkill(
  rawSkill: string,
  options?: {
    bridgeFromSkill?: string | null;
    resumeSkillNames?: Iterable<string>;
  },
): ResolvedCurriculumModule {
  const canonicalSkill = canonicalizeSkillName(rawSkill);
  const explicitBridge = options?.bridgeFromSkill
    ? canonicalizeSkillName(options.bridgeFromSkill)
    : null;

  let detectedBridge: string | null = explicitBridge;
  if (!detectedBridge && options?.resumeSkillNames) {
    const resumeSet = new Set(
      Array.from(options.resumeSkillNames).map((s) => canonicalizeSkillName(s)),
    );
    if (!resumeSet.has(canonicalSkill)) {
      const related = getRelatedSkills(canonicalSkill);
      detectedBridge = related.find((rel) => resumeSet.has(rel)) ?? null;
    }
  }

  if (detectedBridge) {
    const bridgeKey = `${detectedBridge}->${canonicalSkill}`;
    const bridgeTemplate = BRIDGE_CURRICULUM_TEMPLATES[bridgeKey];
    if (bridgeTemplate) {
      return {
        skillName: bridgeTemplate.toSkill,
        title: bridgeTemplate.title,
        description: bridgeTemplate.description,
        bridgeFromSkill: bridgeTemplate.fromSkill,
        suggestedProject: bridgeTemplate.suggestedProject,
        estimatedHours: bridgeTemplate.estimatedHours,
        resources: bridgeTemplate.resources,
      };
    }
    return buildFallbackCurriculum(canonicalSkill, detectedBridge);
  }

  const direct = SKILL_CURRICULUM_CATALOG[canonicalSkill];
  if (direct) {
    return {
      skillName: direct.skillName,
      title: direct.title,
      description: direct.description,
      bridgeFromSkill: null,
      suggestedProject: direct.suggestedProject,
      estimatedHours: direct.estimatedHours,
      resources: direct.resources,
    };
  }

  return buildFallbackCurriculum(canonicalSkill, null);
}

/** Return the deterministic estimated study hours for a skill (respecting bridge discount). */
export function getEstimatedHoursForSkill(
  rawSkill: string,
  bridgeFromSkill?: string | null,
): number {
  return resolveCurriculumForSkill(rawSkill, { bridgeFromSkill }).estimatedHours;
}

export function listCatalogSkillNames(): string[] {
  return Object.keys(SKILL_CURRICULUM_CATALOG);
}
