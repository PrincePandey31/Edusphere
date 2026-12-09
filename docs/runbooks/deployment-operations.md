# Deployment operations

## Daily checks

Use `docker compose --env-file deploy/.env -f deploy/compose.yml ps -a` and `scripts/phase14/probe.ps1` locally. A healthy API readiness response confirms the database and Redis checks, not every user workflow. Review analytics and worker logs separately. `docker stats --no-stream` reports resource usage. The probe records status and latency; it does not send alerts.

## Backup and recovery

Run `scripts/phase14/backup.ps1 -VerifyRestore` before a release. Keep the resulting custom-format dump outside Git and copy it to private encrypted off-host storage. Verify SHA-256 after copying. The script tests restoration into a separate temporary database on the same database server and cleans it up; it does not test loss of that host. Never use `docker compose down -v` against a working deployment. A full disaster recovery requires an independent replacement PostgreSQL instance with pgvector installed, a verified backup and separately secured environment secrets. Redis jobs and external side effects need reconciliation.

## Release and rollback

Record the previous Git commit and image IDs before building a new release. Back up and test restoration. Run CI, build the reviewed commit, then start the compose stack. Check readiness, local health samples and role workflows. If a release fails, restore the previous compatible image/commit and repeat checks. Database schema rollbacks require a reviewed migration or a restore into an independent environment; do not reset a live database. The temporary HTTPS link changes whenever a Quick Tunnel is restarted.
