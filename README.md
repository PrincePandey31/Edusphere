






EduSphere
EduSphere is a full-stack learning management system (LMS) that brings course management, learner progress, assessments, certificates and AI-assisted learning into one platform.

I built this project to understand how a real learning platform works beyond basic CRUD operations. My focus was on keeping learning records consistent, separating user permissions, building reliable APIs and integrating AI without giving it control over grades or course completion.

Repository: PrincePandey31/Edusphere
Demo URL: Open EduSphere
Developer: Prince Pandey
Deployment: Docker Compose with Tailscale HTTPS self-hosting
The demo URL requires the host computer, Docker and Tailscale to be online. Public Funnel access must be enabled for reviewers outside the tailnet. Availability is not guaranteed. The application uses synthetic demonstration data; it is not a production student information system.

Table of contents
Project overview
Features
User roles
Technology stack
Architecture
Project structure
Getting started
Demo accounts
Learning workflow
AI learning assistant and study agent
API documentation
Database design
Security and reliability
Testing and CI
Deployment and operations
Development roadmap
Limitations and future improvements
Project overview
Learning platforms need more than a collection of courses and videos. They must also enforce who can access content, when a lesson becomes available, how many assessment attempts a learner can make and whether a certificate can legitimately be issued.

EduSphere handles these requirements through a role-based application backed by PostgreSQL, with a separate Python service for learning analytics and AI. I used a modular backend rather than putting all business logic into the frontend. The frontend is responsible for presentation, while the backend remains responsible for permissions and learning rules.

Main objectives
Provide one place to create, publish and manage structured courses.
Allow learners to enroll, track progress and complete assessments.
Support consistent assessment attempts, grading and certificate eligibility.
Provide course-level analytics for authorized staff.
Offer an AI assistant grounded in accessible course material.
Generate personalized study plans that require learner approval.
Practice deployment, automated testing, monitoring and incident recovery.
Features
Module	Functionality
Authentication	Organization-based login, JWT access tokens, refresh rotation and session revocation
Course management	Draft courses, topics, lessons, prerequisites and publishing
Learning	Enrollment, required lesson completion, access restrictions and progress tracking
Assessments	Multiple-choice questions, scoring, attempt limits and versioned assessments
Assignments	Text submissions, private attachments and rubric-based grading
Certificates	Eligibility verification and duplicate issuance protection
Analytics	Cohort summaries, grading calculations and learner import validation
AI assistant	Enrollment-scoped retrieval, grounded answers, citations and feedback
Study agent	Bounded study-plan generation, approval, rejection and stale-plan detection
Integrations	Mock video, sandbox payments, simulated email, calendar files and background jobs
Operations	Docker images, CI quality gates, health checks, backups and incident drills
User roles
EduSphere has five roles. The UI is tailored to the signed-in role, but access restrictions are enforced by the API rather than relying on hidden buttons.

Role	Main responsibilities
Admin	Organization-level management and permitted administrative operations
Instructor	Course creation, publishing, course management and learning analytics
Author	Authoring course topics and lesson content
Assessor	Assessment and assignment-related operations, including grading
Learner	Enrolling, accessing available lessons, completing assessments, submitting assignments and using AI tools
Exact permissions depend on the route, organization, resource ownership and resource state. A role is not blanket access to all records.

Technology stack
Layer	Technologies
Frontend	Next.js, React, TypeScript, Tailwind CSS, TanStack Query
Backend	Node.js, Express, TypeScript, Zod
Database	PostgreSQL 16, Prisma ORM, pgvector
Cache and jobs	Redis, BullMQ
Python service	Python 3.12, FastAPI, Pydantic, Uvicorn
AI	Retrieval-augmented generation (RAG), deterministic 128-dimensional hash embeddings, optional OpenAI-compatible provider
Authentication	JWT, scrypt password hashing, rotating refresh sessions, role-based authorization
Testing	Vitest, Supertest, React Testing Library, pytest, Playwright configuration
Infrastructure	Docker, Docker Compose, Nginx, GitHub Actions
Documentation	OpenAPI 3.1, Postman, Markdown runbooks
Demo deployment	Tailscale Serve/Funnel, HTTPS
Architecture
The application is organized as a monorepo with a modular Express backend and an independent FastAPI service. PostgreSQL is the source of truth for learning data. Redis supports background processing, while Nginx provides one gateway for frontend and API traffic.

Browser
Tailscale HTTPS
Nginx gateway
Next.js frontend
Express REST API
PostgreSQL + pgvector
Redis
FastAPI analytics and AI
BullMQ worker
OpenAI-compatible endpoint
Optional model provider
The frontend uses a relative /api/v1 URL in the container build. This lets it work behind the same gateway without exposing the database or the internal Python service to the browser. The backend validates authentication, permissions and inputs before processing a request. The Python service is called using a shared internal token.

Project structure
The following tree shows the main directories and selected files; generated files and routine configuration are omitted.

EduSphere/
├── apps/
│   ├── backend/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── modules/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── tests/
│   │   └── prisma7.config.ts
│   └── frontend/
│       ├── app/
│       ├── src/
│       │   ├── api.ts
│       │   ├── workspace.tsx
│       │   ├── assistant.tsx
│       │   └── study-agent.tsx
│       ├── tests/
│       └── e2e/
├── packages/shared/
├── services/learning-analytics/
│   ├── app/
│   ├── tests/
│   ├── requirements.txt
│   └── requirements.lock.txt
├── infra/compose.yml
├── deploy/
│   ├── compose.yml
│   ├── .env.example
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   ├── Dockerfile.analytics
│   └── nginx.conf
├── scripts/
│   ├── phase3/ ... phase12/
│   ├── phase13/
│   ├── phase14/
│   ├── phase15/
│   └── phase16/
├── docs/
│   ├── api/
│   ├── assessments/
│   ├── evidence/
│   └── runbooks/
├── .github/workflows/
├── package.json
└── README.md
Getting started
Requirements
Git
Docker Desktop or Docker Engine with Docker Compose v2
Windows PowerShell for the included .ps1 scripts (or equivalent manual commands on other systems)
Node.js 22 and npm for development and API checks
Python 3.12 for running the Python service outside Docker
Option A: Run the complete application with Docker
The easiest way to run the entire application is Docker Compose. These examples assume the Phase 13–16 files are present in the checked-out branch.

git clone https://github.com/PrincePandey31/Edusphere.git
cd Edusphere

powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase13\init-env.ps1
The initialization script creates deploy/.env with independent random secrets if it does not exist. It preserves an existing environment file. For a fresh local demo, review PUBLIC_ORIGIN=http://localhost:8085 and the sandbox feature flags before starting.

$composeArgs = @('--env-file','deploy/.env','-f','deploy/compose.yml')
docker compose @composeArgs config --quiet
docker compose @composeArgs --parallel 1 build
docker compose @composeArgs up -d --wait --wait-timeout 240
docker compose @composeArgs ps -a
The migration service runs the checked-in database migrations before the API starts. A successful one-shot migration container may be shown as exited with code 0; this is expected.

Open http://localhost:8085.

Invoke-RestMethod http://localhost:8085/health
Invoke-RestMethod http://localhost:8085/ready
The /ready endpoint checks the API's PostgreSQL and Redis dependencies. Python analytics has its own internal readiness check; API readiness alone does not prove every AI or worker operation is healthy.

Option B: Run development services separately
The development stack uses separate PostgreSQL and Redis instances from the deployment stack. Start the development infrastructure and install the workspace dependencies:

docker compose -f infra/compose.yml up -d --wait
npm ci
Copy the backend and frontend example environment files to their local equivalents if they do not already exist. Fill in the local database URL, Redis URL, JWT secret and internal analytics token using the examples and the development compose file. Do not overwrite working configuration.

if (!(Test-Path apps/backend/.env)) { Copy-Item apps/backend/.env.example apps/backend/.env }
if (!(Test-Path apps/frontend/.env.local)) { Copy-Item apps/frontend/.env.example apps/frontend/.env.local }
npm run db:deploy -w apps/backend
npm run db:generate -w apps/backend
Set up the Python virtual environment:

cd services/learning-analytics
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
cd ../..
Start the following commands in separate terminals from the repository root:

npm run dev -w apps/backend
npm run dev -w apps/frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase9\start-analytics.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase11\start-worker.ps1
Service	Development address	Deployment address
Frontend	http://localhost:3100	Gateway at http://localhost:8085
Express API	http://localhost:5100/api/v1	Gateway /api/v1
Python analytics	http://localhost:8100	Internal analytics:8100
PostgreSQL	127.0.0.1:5442	Internal postgres:5432
Redis	127.0.0.1:6382	Internal redis:6379
Environment variables
deploy/.env.example is the starting point for container configuration. Development services also have their own environment files.

Variable	Purpose
PUBLIC_ORIGIN	Exact browser origin, including non-default HTTPS port
GATEWAY_PORT	Local gateway port (default 8085)
POSTGRES_PASSWORD	Deployment database password
DATABASE_URL	PostgreSQL connection string, assembled by Compose for containers
REDIS_URL	Redis connection URL
FRONTEND_URL	Backend allowed browser origin, derived from PUBLIC_ORIGIN in Compose
JWT_ACCESS_SECRET	Access-token signing secret
ANALYTICS_SERVICE_URL	Internal Python service address
ANALYTICS_INTERNAL_TOKEN	Shared internal service credential
NEXT_PUBLIC_API_URL	Browser API base; /api/v1 for container builds
AI_ENABLED	Enables the learning assistant
AI_PROVIDER	mock or openai-compatible
AI_MODEL, AI_BASE_URL, AI_API_KEY	Optional Python model provider configuration
AGENT_ENABLED	Controls new study-plan actions and approvals
SANDBOX_PAYMENTS_ENABLED	Enables simulated payments; keep disabled for public access
SANDBOX_PAYMENT_SECRET	Local sandbox webhook signing secret
MOCK_EMAIL_FAIL	Simulates notification provider failure
Never commit actual .env files, private keys, API tokens or database passwords. Use exact public origins instead of wildcard CORS rules.

Demo accounts
The demo organization slug is edusphere-demo (EduSphere Demo Academy).

Role	Email
Administrator	admin@edusphere.test
Instructor	instructor@edusphere.test
Author	author@edusphere.test
Assessor	assessor@edusphere.test
Learner	learner@edusphere.test
The password is set locally using EDUSPHERE_DEMO_PASSWORD. I do not publish the shared demo password in this repository. Ask the maintainer for approved reviewer credentials privately.

For a fresh private development database, seed the five accounts with a strong demo-only password (12–128 characters). Run this only with the development database configured and the public tunnel disabled:

$secure = Read-Host 'New local demo password' -AsSecureString
$env:EDUSPHERE_DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
try {
    npm exec -w apps/backend -- tsx src/modules/auth/seed-demo.ts
} finally {
    Remove-Item Env:EDUSPHERE_DEMO_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable secure
}
For an isolated local container demo, the same seed can be run against the deployment database using the command below only while public access is disabled. This overrides NODE_ENV for the seed process, not the running API. The seed refuses production mode by design.

$secure = Read-Host 'New local demo password' -AsSecureString
$password = [System.Net.NetworkCredential]::new('', $secure).Password
try {
    docker compose @composeArgs exec -T -e NODE_ENV=development -e "EDUSPHERE_DEMO_PASSWORD=$password" api node dist/modules/auth/seed-demo.js
} finally {
    Remove-Variable password,secure -ErrorAction SilentlyContinue
}
Seeding is idempotent: existing accounts are preserved, not reset. Before exposing a demo publicly, rotate shared/default credentials, revoke old sessions, use unique passwords for privileged accounts and ensure all records are synthetic. The seed command is not a password rotation utility. Keep public registration disabled unless deliberately configured for a safe environment.

Learning workflow
A sample course for demonstrating the platform is Python Programming for Beginners. The following is a suggested dataset, not a course automatically installed by the seed script.

Topic	Required lessons
Python Fundamentals	Introduction to Python; Variables and Data Types
Python Control Flow and Functions	Conditional Statements and Loops; Functions in Python
Suggested assessment: Python Fundamentals Quiz, five questions worth ten points each, three attempts, 70% passing score. Suggested assignment: Student Marks Calculator, graded using a four-criterion rubric.

Sign in as an instructor and create a draft course.
Add topics, lessons, prerequisites, assessments and assignments before publishing.
Sign in as a learner and enroll in the published course.
Open the AI assistant and create a study plan while unfinished lessons are available.
Complete lessons in the required order, take the assessment and submit the assignment.
Sign in as an authorized assessor to grade the assignment.
Return to the learner dashboard and request a certificate when eligible.
Course publication locks the published content in the current workflow. The API validates lesson prerequisites, attempt limits, submissions and certificate conditions instead of trusting client-side progress.

AI learning assistant and study agent
Learning assistant (RAG)
The assistant helps a learner ask questions about their enrolled course without revealing locked lessons or unrelated content.

The default mock provider uses lexical matching and extractive responses. The embeddings are deterministic 128-dimensional signed hash vectors, not a trained semantic embedding model. Retrieval uses pgvector cosine distance. The assistant considers up to 30 unlocked lessons and four retrieval candidates. It returns a no-evidence response when appropriate and validates quotations against source text.

The optional OpenAI-compatible provider is configured on the Python service. It receives bounded authorized lesson chunks and the learner question. Transient provider failures can fall back to mock responses; internal service or validation failures may return 503. External model usage is optional and may incur provider costs. Do not send real learner data to external services without approval.

The assistant does not grade assignments, complete lessons, unlock content or issue certificates.

Study-plan agent
The agent is a separate deterministic TypeScript state machine. It allocates a requested 10–120 minute study budget to available unfinished lessons using two fixed read-only tools:

get_progress
list_available_lessons
A proposal requires explicit approval. The API rechecks progress before accepting the decision, and a changed snapshot can make the plan stale. Matching repeated requests are idempotent. Plans are advisory and do not change grades, attempts, lesson access or completion. This implementation does not claim live LLM tool selection, LangGraph or a separate MCP server.

External integrations
The integration module uses simulated providers so the application can be demonstrated without paid services:

Mock video access metadata restricted to authorized lessons.
Database-backed private assignment attachments, not external object storage.
Sandbox checkout and signed webhook processing with replay protection; no real payment collection.
Calendar .ics generation and simulated email notices.
Redis/BullMQ jobs for background integration processing and retry handling.
API documentation
The Express API is versioned under /api/v1. Health endpoints are exposed at the gateway root. Protected routes require a valid access token and resource-level authorization.

Method	Path	Purpose
GET	/health	API health
GET	/ready	Dependency readiness
POST	/api/v1/auth/login	Sign in
GET	/api/v1/auth/me	Current user
POST	/api/v1/auth/refresh	Rotate refresh session
POST	/api/v1/auth/logout	Revoke session
GET	/api/v1/courses	Course catalog
POST	/api/v1/courses	Create draft course
POST	/api/v1/courses/:courseId/publish	Publish course
POST	/api/v1/courses/:courseId/enroll	Enroll in course
GET	/api/v1/enrollments	Own enrollments
GET	/api/v1/enrollments/:enrollmentId/progress	Learning progress
POST	/api/v1/enrollments/:enrollmentId/lessons/:lessonId/complete	Complete lesson
POST	/api/v1/enrollments/:enrollmentId/assessments/:assessmentId/attempts	Start attempt
POST	/api/v1/enrollments/:enrollmentId/attempts/:attemptId/submit	Submit exam answers
POST	/api/v1/enrollments/:enrollmentId/assignments/:assignmentId/submit	Submit assignment
POST	/api/v1/enrollments/:enrollmentId/certificate	Request certificate
GET	/api/v1/courses/:courseId/analytics	Authorized course analytics
POST	/api/v1/enrollments/:enrollmentId/assistant	Ask AI assistant
POST	/api/v1/enrollments/:enrollmentId/agent/runs	Create study-plan run
POST	/api/v1/enrollments/:enrollmentId/agent/runs/:runId/advance	Advance proposal
POST	/api/v1/enrollments/:enrollmentId/agent/runs/:runId/decision	Approve or reject plan
This table is a subset of the 49 operations documented in the Phase 15 OpenAPI contract. For exact parameters, roles, request bodies and response codes, consult the source contract:

OpenAPI specification
Offline API reference
Postman collection
Postman local environment
Agent tool contracts
node scripts/phase15/check-contract.mjs
Start-Process (Resolve-Path docs/api/index.html)
Import the Postman files, set baseUrl to http://localhost:8085, set publicOrigin to the actual configured origin and enter a private demo password. Execute login before protected requests. Tokens are stored in the local Postman environment; clear them when finished. Run individual requests on synthetic data rather than executing all mutations on the public database.

Export the running Python service OpenAPI specification:

powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase15\export-analytics.ps1
Internal /v1 routes use the X-Internal-Token header and are not public browser APIs. The exported docs/api/analytics.openapi.json is generated by the script.

Database design
The schema uses PostgreSQL, Prisma migrations, tenant-aware relationships, uniqueness constraints and transactions. Main entities include:

Domain	Models
Identity	Organization, User, AuthSession
Courses	Course, Topic, Lesson, LessonPrerequisite
Learning	Enrollment, LessonProgress
Assessments	Assessment, AssessmentVersion, Question, Attempt
Assignments	Assignment, RubricCriterion, Submission, RubricScore
Certification	Certificate
AI	AiChunk, AiRequest, StudyPlanRun
Integrations	CoursePaymentPolicy, SandboxCheckout, IntegrationNotice, SubmissionAttachment
This is a simplified conceptual relationship diagram. The Prisma schema and migrations are authoritative for actual fields, constraints and relationships.

Security and reliability
Security is part of the business logic, not just authentication middleware.

Passwords are hashed with scrypt; access JWTs are short-lived and refresh sessions rotate and can be revoked.
Role checks and organization/resource ownership checks restrict data access.
Zod validates request payloads. Origin validation, rate limits and HTTP security headers add defense in depth.
Required lessons, assessment attempt limits, grading rules and certificate eligibility are validated on the server.
Idempotency and database constraints protect against duplicate attempts, requests, certificates and sandbox events where implemented.
AI retrieval is restricted to authorized content, and the study agent has no unrestricted tools or learning-record write access.
Database, Redis and the internal analytics service are not exposed as public host ports in the deployment compose stack.
Sandbox payment signing secrets and tokens must remain private. Production-oriented deployment disables open registration and public sandbox payments should be disabled.
These controls are not a substitute for a production security review, distributed rate limiting, secret rotation, monitoring and privacy compliance.

Testing and CI
The project includes unit tests, isolated integration tests, frontend component tests, Python tests, golden AI evaluations, browser test configuration and incident drills.

npm run db:validate -w apps/backend
npm run db:generate -w apps/backend
npm run build -w apps/backend
npm run test -w apps/backend
npm run typecheck -w apps/frontend
npm run test -w apps/frontend
npm run build -w apps/frontend
Run Python tests with the virtual environment installed:

cd services/learning-analytics
.\.venv\Scripts\python.exe -m pytest -q
cd ../..
Run the full Phase 12 regression suite with development dependencies running and the Python service enabled:

powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase12\run-regression.ps1
Run the local API documentation check and deployment API smoke tests:

node scripts/phase15/check-contract.mjs
node scripts/phase15/smoke.mjs
The smoke script can additionally test authenticated learner routes when EDUSPHERE_PHASE15_PASSWORD is supplied temporarily in the environment. It targets the local Docker gateway and reads its configured origin.

Incident recovery
The Phase 16 suite simulates internal AI outages, corrupted retrieval results, disabled study-agent actions and subsequent recovery. The isolated test runner creates a temporary development database instead of modifying deployment records.

docker compose -f infra/compose.yml up -d --wait
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\test-isolated.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\incident-drill.ps1 -IncludeBackup
The backup option requires the deployment database to be running. Check docs/evidence/phase16/incident-summary.json for actual results.

GitHub Actions
edusphere-ci.yml: dependency installation, Prisma validation, builds, tests, Python evaluations, dependency audit, isolated integrations and container smoke tests.
api-contract.yml: API and tool contract verification.
incident-readiness.yml: incident recovery checks.
I use feature branches, meaningful commit messages and pull requests to keep the development history organized. Changes should be merged after the relevant CI checks pass.

Verification status
A recorded Phase 12 local regression run passed all 16 verification groups, including backend/frontend builds and tests, Python/golden evaluations and isolated Phase 3–12 integration tests. Phase 13 CI success was reported during development. The Phase 16 Python provider-failure tests and golden evaluations passed in the package verification environment (11 tests total).

The initial local Phase 16 backend run applied all six migrations and created the test enrollment, but failed four tests due to an undefined enrollmentId variable in the test helper. A test-file correction was provided. A successful rerun has not been recorded here. Review the latest CI run and local incident summary before claiming the final suite is green. Browser E2E completion and current public availability also require verification.

Deployment and operations
Tailscale HTTPS deployment
EduSphere uses the local gateway at 127.0.0.1:8085. My demo configuration uses Tailscale HTTPS port 8443 to avoid changing the separate MarketSphere deployment on port 443.

https://laptop-gkpsj33c.tail744475.ts.net:8443
  -> Tailscale HTTPS
  -> http://127.0.0.1:8085
  -> Nginx -> frontend / API
After installing and signing in to Tailscale, check existing forwarding rules and confirm your chosen port is free:

tailscale serve status
tailscale funnel status
$dns = (tailscale status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.')
$url = "https://${dns}:8443"
Set PUBLIC_ORIGIN in deploy/.env to the exact value of $url and set SANDBOX_PAYMENTS_ENABLED=false. Preserve all other secrets. The Phase 14 set-origin.ps1 helper accepts Tailscale origins only after its original Cloudflare-only validation has been extended; if the helper is not updated, edit those two settings manually.

Apply the configuration without replacing the database:

docker compose @composeArgs up -d --wait --no-deps api worker
docker compose @composeArgs restart gateway
docker compose @composeArgs exec -T api printenv FRONTEND_URL
Test privately first:

tailscale serve --bg --https=8443 http://127.0.0.1:8085
Serve is limited to the tailnet. To make a demo publicly accessible, first secure all demo accounts, revoke old sessions, disable sandbox payments and verify that the database contains no private data. Funnel does not provide the Cloudflare email protection used in earlier testing.

tailscale serve --https=8443 off
tailscale funnel --bg --https=8443 http://127.0.0.1:8085
tailscale funnel status
Invoke-RestMethod "$url/ready"
Check the public URL in a browser and on a device outside the tailnet. To stop only EduSphere's public forwarding, use tailscale funnel --https=8443 off. Do not reset all forwarding rules if other applications use Tailscale.

This is a self-hosted demo, not permanent cloud hosting. Tailscale configuration, host uptime and network access determine availability.

Monitoring and logs
docker compose @composeArgs ps -a
docker compose @composeArgs logs --tail 50 api
docker compose @composeArgs logs --tail 50 analytics
docker compose @composeArgs logs --tail 50 worker
docker stats --no-stream
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase14\probe.ps1 -Samples 5 -IntervalSeconds 10
The Phase 14 probe checks the local gateway and records HTTP status codes and latency in docs/evidence/phase14/health-samples.jsonl. Test Tailscale's external address separately; the original probe accepts only localhost and Quick Tunnel origins.

Backups
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase14\backup.ps1 -VerifyRestore
This creates a PostgreSQL custom-format dump outside the repository, verifies the archive and checksum, restores into a temporary database and checks the restored schema before cleanup. It does not overwrite the live database. Backup files are stored under $HOME/EduSphere-backups by default. Keep them private and maintain an encrypted off-host copy for real disaster recovery.

For ordinary shutdown use docker compose @composeArgs stop. Avoid docker compose down -v unless you explicitly intend to delete database and Redis volumes.

See deployment operations and incident response for more details.

Common issues
Issue	What to check
Missing deploy/compose.yml	Confirm Phase 13 files were merged into the checked-out branch
Untrusted request origin	Match PUBLIC_ORIGIN and running FRONTEND_URL to the exact browser origin
Browser says request failed	Inspect Network request URL, status and response; use /api/v1 in Docker builds
Invalid credentials	Verify organization slug, email, password and seeded database
Registration unavailable	Open registration is intentionally disabled in deployment
AI returns 503	Check analytics container, internal token and feature flags
Prisma schema/client mismatch	Apply tracked migrations and regenerate client
Tailscale opens another project	Check HTTPS port and local forwarding target
Phase 16 tests report undefined enrollmentId	Verify the test helper uses the declared enrollment variable; rerun isolated tests
Development roadmap
I developed EduSphere in 16 phases so each major module could be implemented and tested independently.

Phase	Scope
01	Project initialization and monorepo setup
02	PostgreSQL, Redis and application infrastructure
03	Learning data model and course management
04	Authentication and authorization
05	Enrollment, prerequisites and progress tracking
06	Assessments, assignment grading and certificates
07	Python grading and learning analytics
08	Role-based frontend dashboards
09	Retrieval-based AI learning assistant
10	Study-plan agent and human approval
11	External integration simulations and background jobs
12	Security, concurrency and regression testing
13	Docker, Git governance and CI/CD quality gates
14	HTTPS demo deployment, monitoring and backup procedures
15	API documentation and assessment evidence
16	Incident recovery and final operational verification
The roadmap describes the implementation packages, not a certification that every final check has passed.

Limitations and future improvements
EduSphere is an assessment and learning project. Several features were intentionally kept practical for a zero-cost demonstration:

Replace deterministic lexical embeddings with evaluated semantic embeddings and add background indexing.
Expand AI evaluation coverage, retention controls and provider observability.
Add a separately evaluated MCP adapter or model-controlled tool orchestration if required.
Replace simulated email, video and payment providers with approved production integrations; move private attachments to object storage.
Add stronger public deployment controls, distributed rate limiting and administrative account-management workflows.
Expand strict response schemas, browser E2E coverage and operational alerts.
Move to a persistent cloud environment with managed backups, continuous monitoring and automated releases.
Finish and record final Phase 16 integration, restore and public deployment verification.
Author
Prince Pandey

I developed EduSphere as a hands-on project to practice full-stack engineering, database design, secure REST APIs, Python services, AI integration and application operations. The most valuable part of this project was connecting these pieces into a consistent learning workflow and testing the rules that protect learner records.

GitHub: PrincePandey31
Project: EduSphere





