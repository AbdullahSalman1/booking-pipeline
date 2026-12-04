# 1. Pipeline Architecture

> **Implementation status:** the backend pipeline is fully implemented and running: lint ‖ test, then build, then docker, then deploy. The `frontend` app and its jobs (shown in *italics* and dashed in the diagram) are the planned next step. They slot into the existing matrices without changing the structure.

## 1.1 Assumptions

| # | Assumption |
|---|------------|
| A1 | The project is a **monorepo** with two npm projects: `frontend/` (React + TS) and `backend/` (Node.js + TS). Each one has its own `package.json` and `package-lock.json`. |
| A2 | Each project has these npm scripts: `lint` (ESLint), `format:check` (Prettier `--check`), `typecheck` (`tsc --noEmit`), `test` (Jest) and `build`. |
| A3 | Backend tests need a real **PostgreSQL** database. CI provides one as a GitHub Actions *service container*. |
| A4 | The app ships as **one Docker image**: the backend serves the built frontend as static files. Images go to **GitHub Container Registry (GHCR)**. |
| A5 | The cloud platform is generic (for example AWS ECS, Azure Container Apps or Render). Deployment is **simulated**. The steps that would call the provider are shown as `echo` commands. |
| A6 | Node.js **20 LTS** on `ubuntu-latest` runners. |
| A7 | `main` is protected: no direct pushes, and pull requests need the CI checks to pass before they can be merged. |

## 1.2 Triggers

| Event | Branches | What runs | Why |
|-------|----------|-----------|-----|
| `pull_request` | targeting `main` | Lint, Test, Build | Check every change **before** merging. Nothing is deployed. |
| `push` | `main` only | Lint, Test, Build, **Docker image, Deploy** | A merge into `main` is an approved change, so it can be shipped. |
| `workflow_dispatch` | any | Same as push | Lets someone re-run or redeploy by hand. |

- **Pushes to feature branches do not trigger the pipeline.** Opening a PR already runs CI. Also running on every branch push would run the same checks twice and waste runner minutes.
- **Docs-only changes are skipped on `push` to `main`** (`paths-ignore: ['**.md', 'docs/**']`), because there is nothing to rebuild or redeploy. They are **not** skipped on PRs: lint, test and build are required checks, and a required check that never runs would block the merge.

## 1.3 Jobs / stages

| Stage | Job | Runs on | Depends on (`needs`) | Purpose |
|-------|-----|---------|----------------------|---------|
| 1. Verify | `lint` (matrix: backend, *frontend*) | PR + main | — | ESLint, Prettier check, TypeScript type check |
| 1. Verify | `test-backend` | PR + main | — | Jest unit and integration tests against a **Postgres service container** |
| 1. Verify | *`test-frontend` (planned)* | PR + main | — | *Jest unit tests. This is a separate job so it doesn't start a database it doesn't need.* |
| 2. Build | `build` (matrix: backend, *frontend*) | PR + main | `lint`, `test-backend` (+ *`test-frontend`*) | `npm run build`. Uploads `dist/` as an artifact. |
| 3. Package | `docker` | main only | `build` | Downloads the artifacts, builds the image, pushes it to GHCR tagged with the commit SHA |
| 4. Deploy | `deploy-production` | main only | `docker` | Uses the `production` **environment** (needs manual approval), deploys the image, then runs a smoke test |

### Parallel vs sequential

- **Parallel:** lint and the test jobs do not depend on each other, so they start together. Today that is `lint · backend` ‖ `test · backend`. With the frontend added, the `lint` matrix plus one test job per app gives **4 jobs at once**, and the two `build` jobs also run side by side.
- **Sequential:**
  - `build` waits for lint and test. There is no point building code that fails its checks.
  - `docker` needs the build output.
  - `deploy` needs the image.

## 1.4 Where deployment lives

Deployment is **in the same workflow file**, but the deploy jobs are guarded by
`if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'`.

Why one workflow:
- `deploy` can depend on the CI jobs with `needs:`. This guarantees that only code that passed every check is deployed.
- Build artifacts can be shared between jobs in **the same run**. Sharing them across separate workflows is harder.
- There is one file to read and one place to see the whole flow.

The trade-off is that the file is longer. If deployment became more complex (several environments or regions), we would move it into a separate **reusable workflow** (`workflow_call`).

## 1.5 Pipeline diagram

```mermaid
flowchart LR
    T1([pull_request → main]):::trigger
    T2([push → main / manual]):::trigger

    subgraph S1[Stage 1 · Verify  — parallel]
        direction TB
        LF[lint · frontend]
        LB[lint · backend]
        TF[test · frontend]
        TB[test · backend<br/>+ Postgres service]
    end

    subgraph S2[Stage 2 · Build — parallel]
        direction TB
        BF[build · frontend]
        BB[build · backend]
    end

    ART[(artifacts<br/>frontend-dist<br/>backend-dist)]

    subgraph S3[Stage 3 · Package — main only]
        D[docker build & push<br/>ghcr.io/…:sha]
    end

    subgraph S4[Stage 4 · Deploy — main only]
        A{{manual approval<br/>environment: production}}
        P[deploy-production<br/>+ smoke test]
    end

    T1 --> S1
    T2 --> S1
    S1 -->|all must pass| S2
    S2 --> ART
    ART -->|skipped on PRs| D
    D --> A --> P
    P -.->|on failure| RB[rollback to previous image]

    classDef trigger fill:#e3f2fd,stroke:#1565c0;
    classDef planned stroke-dasharray: 5 5,color:#777;
    class LF,TF,BF planned
```

**How to read it:** every trigger runs stage 1, where all jobs run in parallel (dashed = planned frontend jobs). Stage 2 starts only if *all* of them pass. On a pull request the pipeline stops after the build. On `main` it continues to package and deploy, and it pauses for a reviewer before production.
