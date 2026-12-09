# Phase 2 - Infrastructure Setup

## Overview

This phase establishes the foundation for the EduSphere
learning management platform.

PostgreSQL is used as the primary database, Redis will
support caching and background processing, and Prisma
provides typed database access.

The Express backend handles the main application APIs.
A separate FastAPI service will handle grading, learning
analytics and AI-related processing in later phases.

## Local Services

| Service | Port |
|---------|------|
| Backend API | 5100 |
| PostgreSQL | 5442 |
| Redis | 6382 |
| Analytics | 8100 |

## Setup

Start infrastructure:

docker compose -f infra/compose.yml up -d --wait

Install Node dependencies:

npm ci

Generate Prisma client:

npm run db:generate -w apps/backend

Apply existing migrations:

npm run db:deploy -w apps/backend

Start backend:

npm run dev -w apps/backend

## Verification

The API exposes /health and /ready endpoints.

The readiness endpoint checks actual PostgreSQL and
Redis connectivity and returns HTTP 503 when either
required dependency is unavailable.

## Design Decisions

- PostgreSQL is the primary source of business data.
- Database and Redis ports are restricted to localhost.
- Prisma provides type-safe database operations.
- FastAPI is separated from the main business API.
- pgvector support is available for future AI retrieval.
- Environment variables are kept outside version control.

## Testing

Backend tests cover health, readiness, dependency
failures, invalid input and unknown routes.

Python tests cover the analytics service foundation.

Actual test execution evidence is stored separately.

## Limitations

This phase provides infrastructure only. Learning
workflows, authentication, grading, analytics and AI
features are implemented in later phases.
