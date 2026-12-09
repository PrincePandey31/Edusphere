# Phase 4 - Authentication and authorization

The API authenticates users within an organization. Registration is disabled unless a single organization slug is configured in OPEN_REGISTRATION_ORG. Self-registration always creates a learner. Passwords use salted scrypt; signed access JWTs expire in 15 minutes. Refresh tokens are opaque random values, stored only as hashes, rotated atomically and expire after seven days from login. Logout revokes the session, including previously issued access tokens. Roles are read from the database on every authenticated request.

## Endpoints

All paths are under /api/v1. POST /auth/register accepts organization, email, name, password; POST /auth/login accepts organization, email, password; POST /auth/refresh accepts refreshToken. GET /auth/me and POST /auth/logout require a bearer token. GET /courses returns published courses in the caller's organization. POST /courses creates a draft; POST /courses/:courseId/topics and POST /courses/:courseId/topics/:topicId/lessons require an author, instructor or admin with appropriate course access.

## Local setup

Install jose and express-rate-limit, migrate the database and generate Prisma client. Set a random JWT_ACCESS_SECRET in apps/backend/.env. Never commit the actual value. Seed synthetic users using EDUSPHERE_DEMO_PASSWORD and the seed-demo.ts script. Run the isolated test script after migration. Use HTTPS outside localhost. Tokens are returned in JSON, not cookies; future UI should hold tokens in memory and avoid logging them.

## Limitations

Rate limiting is local to one process, and will need a shared store and trusted proxy configuration for deployment. Refresh replay is rejected; automatic family-wide revocation on replay is not implemented. Course publication, lesson access, attempt eligibility, grading and certificate authorization are deferred. No external AI tools or retrieval are exposed in this phase. Record actual tests rather than claiming they pass before execution.
