# 3. Scenario Answers

## 1. Tests now take 15 minutes. How would you reduce pipeline time?

- **Split (shard) the tests across parallel jobs.** Jest supports `--shard=1/4`. A matrix of 4 shards turns 15 minutes into about 4 minutes:
  ```yaml
  strategy:
    matrix:
      shard: [1, 2, 3, 4]
  steps:
    - run: npm test -- --shard=${{ matrix.shard }}/4
  ```
- **Run only what changed.** On PRs, use `jest --changedSince=origin/main`, plus path filters so a frontend-only change doesn't run backend tests. The full suite still runs on `main`.
- **Separate fast and slow tests.** Unit tests run on every PR, while slow end-to-end tests run on `main` or nightly.
- Keep the existing speed-ups: the npm cache, lint running in parallel with tests, and `cancel-in-progress` so outdated runs stop.
- **Measure first.** Check which tests are slow (`jest --verbose`) and fix those, for example by sharing one database setup instead of creating it per test.

## 2. The team adds a staging environment. How would the deployment flow change?

```
build → docker → deploy-staging (automatic) → smoke tests → ✋ approval → deploy-production
```
- Add a `deploy-staging` job with `environment: staging`. It needs no approval, so every merge to `main` goes to staging automatically.
- `deploy-production` then `needs: deploy-staging`, and keeps its required reviewer.
- **The same image (same SHA tag) is promoted** from staging to production. It is never rebuilt, so production gets exactly what was tested on staging.
- Each environment has its own secrets (`DEPLOY_TOKEN`, database URL), so staging can never touch production data.
- Optionally, move the two deploy jobs into a reusable workflow called with `environment: staging|production`, to avoid duplicating them.

## 3. A developer pushes several commits quickly. Should all pipeline runs execute?

**On a PR: no.** Only the latest commit matters, because older runs check code that has already been replaced. This is already in the workflow:
```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```
Each new push cancels the previous run for the same PR, which saves runner minutes and gives faster feedback.

**On `main`: runs are not cancelled.** Cancelling could stop a deploy halfway. They queue instead, and `concurrency: deploy-production` ensures only one deploy runs at a time.

## 4. Dependency installation is repeated in several jobs. Is there a better approach?

The jobs run on separate machines, so each one must have dependencies installed. The options are:

| Approach | Verdict |
|---|---|
| **Cache the npm download folder** (`setup-node` `cache: npm`) | ✅ **Used.** `npm ci` then installs from the local cache in seconds. It is simple and always correct. |
| Cache `node_modules` keyed on the lockfile hash, and skip `npm ci` on a cache hit | Faster, but riskier: the cache depends on the OS and Node version, and a stale cache can hide problems. |
| One "install" job that uploads `node_modules` as an artifact | Usually **slower**. `node_modules` has thousands of small files, so uploading and downloading them takes longer than `npm ci` with a warm cache. |
| A **composite action** (`.github/actions/setup`) containing checkout, setup-node and npm ci | ✅ A good next step for **maintainability**: removes the copy-paste, though it doesn't change speed. |
| Merge lint and test into one job | Fewer installs, but parallelism is lost and the failure messages are less clear. |

**Choice:** keep separate parallel jobs, use the npm cache, and later move the repeated setup steps into a composite action.

## 5. A deployment fails halfway. How would you reduce the risk of a broken environment?

- **Immutable, versioned images.** Every image is tagged with its commit SHA, so the last good version always exists and rolling back is just a redeploy.
- **Automatic rollback.** The deploy job records the currently running version first. If the deploy or smoke test fails, the `if: failure()` step redeploys that version.
- **A smoke test after deploy** (`/health`), so the job only succeeds when the new version actually responds.
- **Zero-downtime strategies**, which the platform provides:
  - *Rolling update:* replace instances one at a time, and only keep going while the health checks pass.
  - *Blue-green:* start the new version next to the old one, then switch traffic only after it passes checks, and switch back instantly if needed.
  - *Canary:* send 5% of traffic to the new version first.
- **Never two deploys at once, and never cancel one halfway:** `concurrency: deploy-production`, with `cancel-in-progress: false`.
- **Safe database migrations:** only backward-compatible changes (add a column, don't rename one), so the old version still works if we roll back. `CREATE TABLE IF NOT EXISTS` is idempotent, so re-running it is safe.
- **Staging first** (scenario 2) catches most problems before production.
