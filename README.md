# Booking Platform: GitHub Actions Pipeline Design

CI/CD pipeline for an online booking platform (Node.js + TypeScript, PostgreSQL, Jest, ESLint, Prettier, Docker), built as a pipeline design assignment.

## Deliverables

| Deliverable | Where |
|---|---|
| Pipeline architecture and diagram | [docs/01-architecture.md](docs/01-architecture.md) |
| Workflow implementation (YAML) | [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml) |
| Decision rationale | [docs/02-decisions.md](docs/02-decisions.md) |
| Scenario answers | [docs/03-scenarios.md](docs/03-scenarios.md) |

## The pipeline in one picture

```
 PR → main ─────┐                         push/merge → main ─────┐
                ▼                                                 ▼
      [ Lint ] [ Test + Postgres ]   ← parallel           (same checks again)
           └──────┬──────┘
                  ▼ needs both ✅
              [ Build ] → artifact
                  │
   PR: ✋ stop     │  main only:
                  ▼
            [ Docker → GHCR ]
                  ▼
     ✋ approval (environment: production)
                  ▼
     [ Deploy → smoke test → rollback on failure ]
```

## How the team works (GitHub Flow)

1. Create a short-lived branch from `main`: `feat/…`, `fix/…`, `docs/…`.
2. Write commits using [Conventional Commits](https://www.conventionalcommits.org/), for example `feat: add bookings API`.
3. Open a pull request. CI runs lint, test and build.
4. `main` is protected by a **ruleset**: a PR is required, `Lint · backend`, `Test · backend` and `Build · backend` must pass, and force-push and deletion are blocked.
5. Merge, then delete the branch. The merge triggers the pipeline on `main`: checks, Docker image, then deploy after approval.

## Assumptions

- The repo holds `backend/` (Node.js + TypeScript API). A React `frontend/` is planned and slots into the existing matrix (`app: [frontend, backend]`).
- Backend tests use a real PostgreSQL **service container** in CI.
- Images are pushed to **GitHub Container Registry**, tagged with the commit SHA.
- The cloud platform is generic. Deployment is **simulated**: the commands a real provider would run are shown as comments.
- Node.js 20 LTS on `ubuntu-latest`.

## Run locally

```bash
cd backend
npm ci
npm run lint && npm run format:check && npm run typecheck && npm run build

# tests need PostgreSQL:
docker run -d --name booking-db -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=booking_test -p 5432:5432 postgres:16
DATABASE_URL=postgres://test:test@localhost:5432/booking_test npm test
```
