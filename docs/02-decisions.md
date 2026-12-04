# 2. Key Decisions

Workflow file: [`.github/workflows/ci-cd.yml`](../.github/workflows/ci-cd.yml) · Diagram: [01-architecture.md](01-architecture.md)

## 2.1 Parallelism

**What runs in parallel:** `lint` and `test-backend` start at the same time. They are independent. Lint only *reads* the code (ESLint, Prettier, TypeScript) and does not need the test results. Tests *run* the code and do not need the lint results. Each job gets its own runner, so the stage takes as long as the slowest job instead of the sum of both.

**What is sequential, and why:**

| Job | `needs` | Reason |
|-----|---------|--------|
| `build` | `lint`, `test-backend` | There is no point building code that failed a check. It would waste minutes and could produce a broken artifact. |
| `docker` | `build` | It packages the compiled output, so it cannot start before that output exists. |
| `deploy-production` | `docker` | It deploys the image, so the image must exist first. |

`lint` uses a **matrix** (`app: [backend]`). Adding the frontend later means adding one word (`[frontend, backend]`), and GitHub then runs both copies in parallel without duplicating the job. `fail-fast: false` lets every matrix copy finish, so developers see all lint problems at once and not just the first one.

## 2.2 Caching

| What is cached | How | Invalidated when | Why it helps |
|---|---|---|---|
| npm downloads (`~/.npm`) | `actions/setup-node` with `cache: npm` | `package-lock.json` changes (it is the cache key) | Every job runs on a fresh machine. Without a cache, each job downloads every package again. |
| Docker layers | `cache-from/to: type=gha` | A layer's input changes. The dependency layer is reused until the lockfile changes, and only the small `dist` layer is rebuilt. | `npm ci --omit=dev` inside the image is the slowest step, so skipping it makes the image build much faster. |

**What is deliberately not cached:** `node_modules`. `npm ci` deletes and reinstalls it on purpose, so the install is exactly what the lockfile says. Caching the download folder gives most of the speed without the risk of a stale `node_modules`.

## 2.3 Dependencies and sharing build outputs

- **Each job runs `npm ci`.** Jobs run on separate machines that share nothing, so each one needs its own install. The npm cache makes this fast. `npm ci` (not `npm install`) installs exact lockfile versions, so every run is reproducible.
- **Build outputs are shared as artifacts, not rebuilt.** `build` uploads `backend/dist` with `upload-artifact`, and `docker` downloads it with `download-artifact`. The Dockerfile does **not** compile TypeScript again. The code that ships is exactly the code that passed the checks ("build once, deploy the same thing"). Artifacts are deleted automatically after 7 days.
- The production image installs **runtime dependencies only** (`--omit=dev`). It contains no Jest or ESLint, which makes it smaller and gives it less attack surface.

## 2.4 Triggers

| Event | What runs | Why |
|---|---|---|
| `pull_request` → `main` | lint, test, build | Checks a proposed change **before** it is merged. It never deploys, because the code isn't approved yet. |
| `push` → `main` (a merge) | lint, test, build, **docker, deploy** | Approved code. The checks run **again** because the combination of this PR plus other recently merged PRs has never been tested together. |
| `workflow_dispatch` | same as push | Manual re-run or redeploy. |

- **Pushes to feature branches do not trigger the workflow.** The PR already runs CI, so this would duplicate runs.
- **Docs-only changes:** skipped on `push` to `main` (nothing to rebuild or redeploy), but **not** skipped on PRs. Lint, test and build are *required* checks, and a required check that never runs would block the PR forever.
- **`concurrency`:** a new push to a PR cancels the outdated run. On `main` runs are never cancelled, because stopping a deploy halfway is dangerous.

## 2.5 Failure handling

| What fails | What happens |
|---|---|
| Lint, test or build on a **PR** | The PR shows ❌. `main` is protected by a ruleset where these three checks are **required status checks**, so the Merge button is blocked. The developer fixes it on the same branch and pushes, and CI runs again. |
| Lint, test or build on **`main`** | Because of `needs`, `docker` and `deploy` are **skipped**. Production keeps running the previous version. The team fixes it with a new PR, or reverts the merge. |
| Docker build or push | Deploy is skipped. Nothing reaches production. |
| Deploy or smoke test | The `if: failure()` step **rolls back** to the previously running image. |
| A job hangs | `timeout-minutes` kills it, so no runner is blocked for hours. |

The principle is to **fail fast and fail early**. The cheapest checks run first, and nothing downstream runs after a failure.

## 2.6 Deployment, secrets and approval

- **When:** only on `main`, never from a PR (`if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'`).
- **Same workflow?** Yes. Deploy can then depend on the checks with `needs`, and it can reuse the build artifacts of the same run. If deployment grew (several environments or regions), it would move to a reusable workflow (`workflow_call`).
- **Protecting production:**
  1. Ruleset on `main`: PR required, the 3 required checks, no force-push, no deletion, no bypass.
  2. GitHub **environment `production`** with a **required reviewer**: the deploy job pauses until a human approves it.
  3. `concurrency: deploy-production` means one deploy at a time, never cancelled halfway.
  4. A smoke test, plus automatic rollback.
- **Secrets:**
  - Never in code. Locally they go in an ignored `.env` file.
  - `DEPLOY_TOKEN` is an **environment secret**. Only the `production` job can read it, and only after approval. GitHub masks it in logs.
  - The registry login uses the automatic, short-lived `GITHUB_TOKEN`, so there is no long-lived password.
  - The CI database password (`test/test`) is hard-coded on purpose. It belongs to a throwaway container that exists only during the job.
- **Least privilege:** the workflow default is `contents: read`. Only the `docker` job gets `packages: write`.
- **Versioned images:** each image is tagged with the commit SHA, so every deploy is traceable to a commit, and a rollback means redeploying the previous SHA.

## 2.7 Trade-offs and what would change as the project grows

| Decision | Trade-off |
|---|---|
| One workflow file | Simple and easy to follow, but it gets long. Later, split deploy into a reusable workflow. |
| `npm ci` in every job | A few seconds of repeated install (reduced by the cache), in exchange for fully independent, parallel jobs. |
| Simulated deploy | Shows the flow (approval, secret, smoke test, rollback) without needing a paid cloud account. |
| Checks run again on `main` | Costs extra minutes, but catches integration problems between PRs merged close together. |

**If the team or app grew:**
- frontend jobs added to the matrix
- a staging environment before production
- test sharding
- path filters per app (only test what changed)
- 1+ required human reviewers on PRs
- a merge queue
