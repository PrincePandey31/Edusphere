# Phase 14 - Deployment and monitoring

The Phase 13 stack uses an internal data network and a loopback-only gateway on port 8085. A Quick Tunnel is an optional temporary HTTPS demonstration; it is not a permanent cloud deployment. Use a protected tunnel restricted to approved reviewer email addresses and synthetic records only. The application retains its own authentication and tenant checks. The shared gateway rate limit is conservative; forwarding untrusted client headers is deliberately not enabled.

## Verification

- Run Phase 13 smoke checks locally before opening a tunnel.
- Run `scripts/phase14/backup.ps1 -VerifyRestore` to create and validate a database archive and restore it into a randomly named temporary database. This is a schema smoke check, not a full data-equivalence proof. No working database is replaced. Keep dumps and their manifests private outside Git.
- Start Cloudflare Quick Tunnel using `cloudflared tunnel --url http://127.0.0.1:8085 --allowed-mail reviewer@example.com` (replace with a real approved address; add your own as appropriate). Set the actual returned HTTPS origin with `scripts/phase14/set-origin.ps1 -Origin <url>`. This changes the application's origin allowlist, disables sandbox payments, and recreates API/worker; no data deletion. The gateway is restarted to refresh upstream DNS.
- Open the HTTPS URL in a browser, complete tunnel authentication, sign into a synthetic learner account, check catalog and progress and log out. Check `/ready` in the browser. Record only a sanitized screenshot and actual result. Do not publish privileged demo credentials.
- Run `scripts/phase14/probe.ps1 -Samples 5 -IntervalSeconds 30` for local gateway observations. For an unprotected synthetic-only tunnel, the same script accepts `-Origin` to test HTTPS directly. Protected tunnels require authentication; unauthenticated probes are not valid public availability checks.
- Stop the tunnel after the demonstration. Restore local origin using `set-origin.ps1 -Origin http://localhost:8085`. Sandbox payments remain disabled until explicitly re-enabled for local testing.

## Limitations and remaining cloud requirements

Quick Tunnel has no uptime guarantee, a temporary URL, and depends on the host laptop. A persistent cloud VM with a stable domain, TLS termination, hardened firewall, access management, off-host encrypted backups, external alerting and a verified release/rollback process is required for a permanent deployment. No cloud VM has been provisioned by these scripts. Redis queue state is not included in the PostgreSQL dump. Operational evidence must reflect actual execution, not expected results.
