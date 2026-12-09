#!/usr/bin/env bash
set -euo pipefail
db="edusphere_p16_$(openssl rand -hex 6)"
docker compose -f infra/compose.yml exec -T postgres createdb -U edusphere "$db"
trap 'docker compose -f infra/compose.yml exec -T postgres dropdb -U edusphere "$db"' EXIT
export DATABASE_URL="postgresql://edusphere:edusphere_dev_password@127.0.0.1:5442/$db"
export EDUSPHERE_PHASE16_TEST=1
npm run db:deploy -w apps/backend
npm run test -w apps/backend -- tests/incident-recovery.test.ts
