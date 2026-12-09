# Phase 9 - AI learning assistant

## Design

The assistant is read-only and restricted to the learner's own published course enrollment. Express uses the existing learning progress service to determine unlocked lessons. FastAPI receives a bounded set of lesson text and produces normalized, overlapping chunks and deterministic 128-dimensional signed hashed word-count embeddings. PostgreSQL pgvector ranks current chunk IDs by cosine distance. Source text is not duplicated in the vector table. A change in source text produces a different chunk ID, and re-indexing removes obsolete chunks from the current lesson scope. Deleted lessons cascade to chunks. Revoked or locked lessons never enter the current candidate set.

The default mock provider is extractive, not a trained semantic model. It selects a relevant source based on lexical overlap and refuses when evidence is missing. Optional OpenAI-compatible chat completions select a verbatim quote from the retrieved evidence. Model output is validated against the original text. The assistant cannot invoke tools, change grades, complete lessons, or issue certificates. Source material and questions are treated as untrusted data; quotes are rendered as plain React text. This is defense in depth, not a guarantee against every prompt injection or relevance error.

## Setup

Apply the checked-in migration using `npm run db:deploy -w apps/backend`, then generate the Prisma client and build both applications. Enable `AI_ENABLED=true` and `AI_PROVIDER=mock` in apps/backend/.env. Start the Python service using scripts/phase9/start-analytics.ps1. Start Express and Next.js as in Phase 8. Open My learning, choose an enrolled course and select AI assistant.

For optional hosted/local model selection configure AI_PROVIDER=openai-compatible, AI_BASE_URL (a trusted server-side base URL ending in /v1 where applicable), AI_MODEL and AI_API_KEY if required. Do not commit secrets. A hosted provider receives the question and up to four authorized lesson chunks, so use synthetic material and approved providers. The default mock mode never makes a hosted model call.

## Verification

Python: `python -m pytest tests/test_phase9.py -v` from services/learning-analytics with its virtual environment. Integration: run scripts/phase9/test-isolated.ps1 with the Phase 9 Python service running and AI enabled. The script creates a temporary database and applies all migrations. Do not claim passing integration results until the commands succeed.

## Limits and failure behavior

Maximum 30 unlocked lessons, 12,000 characters per lesson, four retrieval candidates, 500-character question, one extractive answer. Current indexing is synchronous/on demand; no persistent ingestion queue. Hash embeddings are lexical and may collide; they are not semantic embeddings. Provider timeouts are bounded; transient provider failures fall back to extractive mode. The browser can cancel displaying a request, not cancel the already-running backend operation. Disabling the feature or stopping FastAPI leaves ordinary LMS workflows available. Per-process rate limiting and metadata-only request records support basic monitoring. Conversation history is browser-memory only and does not affect retrieval; each question is independent. Feedback is scoped to the user and enrollment. Audit metadata retention automation, distributed rate limiting, token metrics, semantic embedding providers, background indexing, full security evaluation and agent tools are future work. No real learner data should be sent to external providers without approval.
