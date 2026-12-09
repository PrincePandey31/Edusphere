# EduSphere incident response runbook

## 1. Detect

Check `/health`, `/ready`, and the browser network request. Inspect bounded API, analytics and gateway logs. Record time, request ID, affected operation and status code, not user content, access tokens or credentials. Check AI request outcome counts and latency; use access-controlled database queries. Check agent state and approval history. Preserve the existing data and configuration.

For the live deployment, use `docker compose --env-file deploy/.env -f deploy/compose.yml ps -a` and `docker compose --env-file deploy/.env -f deploy/compose.yml logs --since 10m --tail 100 api analytics gateway`. Review logs privately before sharing; headers may contain secrets.

## 2. Contain (operator decision; not part of the automated drill)

If AI fails repeatedly or returns unsafe output, set `AI_ENABLED=false` and `AGENT_ENABLED=false` in the private deployment environment after saving its original values in a secure location. Recreate the affected API, analytics and worker services with `docker compose --env-file deploy/.env -f deploy/compose.yml up -d --no-deps --force-recreate api analytics worker`, then restart the gateway to resolve the API container address. This can briefly interrupt the live service; arrange a maintenance window. Verify readiness and authenticated non-AI workflows. Stop public access if authorization or grade integrity is at risk. Never disable authorization checks, reset all Tailscale routes or erase data volumes.

## 3. Investigate LMS data issues

- Incorrect grade: compare the immutable attempt version, submitted answers and recorded result; do not change a grade directly to conceal a bug.
- Duplicate attempts: inspect request keys, constraints and concurrent transaction outcomes.
- Progress desynchronization: compare server-side lesson progress, prerequisite state and enrollment state; do not trust client state.
- Video access: verify enrollment ownership, unlocked lesson and integration provider. The current provider is a mock; it does not establish real video streaming reliability.
- Incorrect certificate: compare all required lesson and assessment eligibility rules with the recorded certificate; isolate affected records and follow an approved correction process.

## 4. Restore

Test the fixed version or known approved commit in an isolated environment. Where supported, select `AI_PROVIDER=mock` to continue grounded deterministic responses, or keep AI disabled. Re-enable only after the evaluations and approval/integrity checks pass. Restore previous feature flags deliberately, recreate the affected services and verify the gateway. Verify the Tailscale route and login from a separate device. If data recovery is needed, verify a backup in a temporary database first. Restoring a production database requires explicit authorization, downtime planning and a separate restore procedure.

## 5. Learn

Complete the incident report with observations, not invented outcomes. Measure detection and recovery times, note any remaining risks, add regression tests, review with a maintainer and commit the fix. This project has local demo monitoring, not a staffed production incident response service.
