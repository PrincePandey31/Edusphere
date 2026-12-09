#!/usr/bin/env bash
set -euo pipefail
export AI_ENABLED=true AI_PROVIDER=mock AGENT_ENABLED=true SANDBOX_PAYMENTS_ENABLED=true
export SANDBOX_PAYMENT_SECRET=ci-isolated-sandbox-secret-not-for-deployment
export ANALYTICS_SERVICE_URL=http://127.0.0.1:8100
files=(learning-data auth learning-progress assessment-engine analytics portal ai-learning study-agent integrations capstone-integrity)
for i in "${!files[@]}"; do
  phase=$((i+3))
  db="edusphere_p${phase}_$(openssl rand -hex 6)"
  docker compose -f infra/compose.yml exec -T postgres createdb -U edusphere "$db"
  (
    trap 'docker compose -f infra/compose.yml exec -T postgres dropdb -U edusphere "$db"' EXIT
    export DATABASE_URL="postgresql://edusphere:edusphere_dev_password@127.0.0.1:5442/$db"
    export "EDUSPHERE_PHASE${phase}_TEST=1"
    npm run db:deploy -w apps/backend
    npm run test -w apps/backend -- "tests/${files[$i]}.test.ts"
  )
done
