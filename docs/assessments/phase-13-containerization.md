# Phase 13 - Containerization and quality gates

I separated the local development stack from the containerized environment. The new Compose project has independent data volumes. Only the gateway is exposed, on localhost:8085. The frontend calls /api/v1, and Nginx preserves the API prefix. PostgreSQL and Redis are isolated on the data network. The analytics service can fail independently of the core API.

## Run

From the repository root, initialize deploy/.env using scripts/phase13/init-env.ps1. Keep it private. Use `docker compose --env-file deploy/.env -f deploy/compose.yml --parallel 1 build` and then `docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait --wait-timeout 240`. Run scripts/phase13/smoke.ps1. Seed synthetic accounts only when needed. Never use down -v on a database you intend to preserve.

## CI and governance

The workflow tests builds, unit tests, Python evaluations, npm security audit, isolated integration tests and image startup. It does not publish a live deployment. PRs should be reviewed before merging; enable branch protection in GitHub when available. The PR template includes migration and AI regression review. For rollback, rebuild a known good commit; do not reverse a database migration blindly.

## Trade-offs and limitations

The Node images retain development tooling for reliable workspace resolution and Prisma migrations. PostgreSQL/Redis image initialization uses their standard users; application services run unprivileged. The worker smoke check verifies process presence, not delivery. Image tags are version-family tags, not pinned digests. Python uses the existing lock file. Nginx strips forwarded client IP headers for local safety; production needs a separately reviewed trusted-proxy configuration and distributed rate limiting. No TLS, cloud deployment, external storage, live LLM evaluation, or production-grade monitoring is claimed. CI and Docker execution evidence must be collected from real runs.
