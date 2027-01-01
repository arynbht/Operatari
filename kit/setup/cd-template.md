# CD template

What `/setup` writes for CD (refit plan section 3 "CD", work package 3.5). Run it with
`node ${CLAUDE_SKILL_DIR}/cd-template.mjs [repo dir] [--dry-run]`.

## When it writes

Only when the repo deploys: a `Dockerfile`, `fly.toml`, `vercel.json`, `netlify.toml`,
`wrangler.toml`/`.json`, `serverless.yml`, `render.yaml`, `app.yaml`, `Procfile`,
`railway.json`, or a `deploy`, `deploy:staging` or `deploy:production` script in
`package.json`. No signal: nothing is written, and it says so (exit code 0).

The file is `.github/workflows/cd.yml`. When one of the repo's own workflows deploys already, it
is the draft `.github/cd.kit.yml`, which GitHub doesn't run: two that deploy would deploy twice.
Copy what the repo's own lacks, then delete the draft. It never overwrites either.

## What the workflow does

| Event                  | Job                 | Environment  |
| ---------------------- | ------------------- | ------------ |
| Push to `staging`      | `deploy-staging`    | `staging`    |
| Push of a `v*` tag     | `deploy-production` | `production` |

- Migrations (a `migrate`, `db:migrate` or `migrate:deploy` script, or a migrations
  folder) run only in these jobs, before the deploy. The production job waits for the
  `production` environment's approval, so production migrations do too. With no
  migrations found, the step is left out.
- A tag only deploys if its commit is on `main`.
- Deploys queue and are never cancelled half way. `timeout-minutes` is 20.
- The token is `contents: read`; checkout does not persist credentials.
- The deploy step gets `DEPLOY_ENV=staging|production`. It runs the repo's per-environment
  script, else `deploy`, else a TODO line that fails until you fill it in.

## Credentials

Deploy and database credentials are secrets of the `staging` and `production` GitHub
environments, mapped under `env:` of the step that needs them. They are never repository
secrets, never in `.env`, and never in an agent session. The template contains no
`secrets.` reference; you add them.

## Checklist after it is written

1. Create the `staging` and `production` environments (Settings > Environments).
2. Add required reviewers to `production`. This is the approval; the workflow cannot
   create it. GitHub has them for public repos, and for private ones only on Enterprise; on
   Free a private repo has no environments at all
   ([GitHub's docs](https://docs.github.com/actions/reference/workflows-and-actions/deployments-and-environments)).
   Without reviewers nothing waits, and pushing a `v*` tag is the approval.
3. Put deploy and database secrets on the environments only.
4. Replace any TODO line: where it deploys to, and the name of the database's secret. Until
   then a release stops before it touches the database. Real deploys are not exercised by the kit.

## Wiring into `/setup`

It is the "CD template" opt-in of `SKILL.md`.
