# Backlog

Three lists. I order "Next up". Sessions only ever append to "Parked".

## Next up

Ordered. The top line becomes the next `CARD.md`.

1. 2026-12-21 [product] The desktop reads cards with its own parser (now v1 and v2) instead of `@arynbht/operatari-card`; switching it is a new workspace dependency for the desktop, so it needs the owner · seen on review step 2 · `apps/desktop/src/main/kit/parse.ts`
2. 2026-12-25 [debt] Split `runLoop` (426 lines of code, about 28 functions nested in it) into named steps that share an explicit run context, after the first real `operatari run` has passed; pin today's behaviour with the run-loop tests first, and undo the moves made only to fit the file limit (`loop-helpers.ts`, `run-config.ts`) where they don't stand on their own (owner: "park the runLoop split") · `packages/runner/src/loop/run-loop.ts`

## Parked

Anything noticed while working on something else. One line, no fixing.
Format: `- YYYY-MM-DD [product|tool|checklist] <what> · seen on T-NNNN · <file or command>`

- 2026-12-26 [tool] The one-test-run guard refuses a command that only mentions vitest (a commit message) while another session's command line does too · seen on the installer work · `.claude/hooks/guard-commands.mjs`
- 2026-12-26 [product] The stranger test takes any error from Supabase (a 500 or 429 too) for a refusal, so a database that is down reads as "held" · seen on the stranger limits work · `packages/cli/src/commands/stranger/checks/database.ts`
- 2026-12-26 [product] Online shell: the owner signs in from any browser and sees a run that is going in the cloud (today the shell only reads run files on its own PC). Needs sign-in, somewhere private for run records, and a decision on whether it only shows or can also answer questions and stop a run · asked by the owner · `apps/desktop/src/main`
- 2026-12-27 [product] A bugs file: agents log what they catch going wrong there, and the owner picks what to fix at the end of the session. Owner: "Instead of creating a card on the spot to fix it right there and then, add it to a file so at the end of the session I can go through and see which ones to fix." Each line would need what went wrong, where, how bad, and which card saw it; reviewer findings too, which today are written nowhere until a card is held. To decide: how it splits from "Parked" (bugs there, ideas here), and that a bug which blocks the card in hand is still fixed at once · seen on a trial run · `packages/runner/src/pipeline`
- 2026-12-27 [product] A run whose own process crashes still drops the card it was on and builds it again; it could carry on from that work, as it now does after a time limit · seen on the no-restarts work · `packages/runner/src/loop/finish.ts`
- 2026-12-29 [product] An owner's answer that allows a file in plain words ("you may change package.json") doesn't allow it: only an `Allow files:` line does, so the card is held again for the same file · seen on a trial run · `packages/runner/src/loop/answers.ts`
- 2026-12-29 [product] `/setup` should check that a card's folder can build: with `node_modules` linked, Next.js 16's build refuses it unless `turbopack.root` covers both folders, so no pictures were saved. Also: when a repo has a format script that CI runs, the runner should run it with lint · seen on a practice card in a new Next.js project · `kit/setup/ci-template.mjs`, `packages/runner/src/pipeline/checks.ts`
- 2026-12-29 [product] The stranger test doesn't try a poisoned shared cache (`X-Forwarded-Host`), and doesn't look for `security.txt`. ECC's `web-perimeter-owasp-2025-audit` has a safe way to try the first · seen while choosing skills · `packages/cli/src/commands/stranger/checks`
- 2026-12-31 [product] When a merged card changed the lockfile, the linked `node_modules` stays old, so the next card's checks fail with "Cannot find module" and no builder may install. The runner should install in the main checkout while no card is going, or hold saying so · seen on a full app run · `packages/runner/src/pipeline/link-deps.ts`
- 2026-12-31 [product] `check-finished` events carry no duration, so a run can't say how much of its time went to checks · seen while measuring two runs · `packages/runner/src/pipeline/card-checks.ts`
- 2027-01-01 [product] The desktop is built from `packages/runner` and `packages/card`, but CI runs its end-to-end tests only when `apps/desktop` changes; adding the two would catch a break sooner and cost minutes on most pushes · seen on D-37 · `.github/workflows/ci.yml`
- 2027-01-01 [product] The code scan's rules (`kit/setup/templates/semgrep.yml`) cover JavaScript, TypeScript and Python only, and the SQL rule misses calls such as `db.all` and `db.batch`.
- 2027-01-01 [product] The CI steps for a second language pin their set-up actions by tag (`actions/setup-python@v5`), which fails the kit's own `ci.actions-pinned-sha` checklist line.
- 2027-01-01 [product] The Actions minutes `/setup` prints leave out the `e2e` job that each push to `develop` starts.
- 2027-01-01 [product] The guard catches `gh pr merge`, but not the same merge through `gh api` (`-X PUT .../pulls/N/merge`), `gh -R repo pr merge`, or one started by `find -exec`, `timeout` or a script written first · seen on D-40 · `kit/setup/templates/hooks/guard-commands.mjs`
- 2027-01-01 [product] The desktop's "Start a run" doesn't show what in the setup no longer fits the code; `operatari run` prints it, and `--json` has it as `setup` · seen on D-41 · `apps/desktop/src/main/engine/run-start.ts`
- 2027-01-01 [product] The guard lets a session push a `v*` tag, and where GitHub has no reviewers (a private repo below Enterprise) that tag is the release · seen trying `/setup deploy` · `kit/setup/templates/hooks/guard-commands.mjs`
- 2027-01-01 [product] `operatari stranger --init` finds no routes in a plain Node server, and its example never shows `form` or `shows` · seen trying `/setup deploy` · `packages/cli/src/commands/stranger/routes.ts`
- 2027-01-02 [product] `/setup` leaves a project with knip failing its dead-code check, because knip reads the kit's own scripts in `.claude/`; `worktrees.mjs` could add them to knip's ignore list as it does for prettier · seen setting up a new project · `kit/setup/worktrees.mjs`
