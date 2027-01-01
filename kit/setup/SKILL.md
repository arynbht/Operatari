---
name: setup
description: Set a repo up for Operatari, in any language. Writes the CLAUDE.md section, the card template, the commands, the runner's role files, the guard rules, operatari.json with the checks for every language found, and the safety floor (the checklist and the CI scans); branches, CD and the rest are opt-ins offered in one question. Use when the user types /setup or asks to set a repo up for Operatari, or agrees to it after you offered because a repo has no operatari.json. Never start it unasked. Safe to re-run. One part alone: `/setup ci`, `/setup rules`, `/setup security` or `/setup deploy`; `/setup check` only says what no longer fits.
argument-hint: "[ci | rules | security | deploy | check]"
---

Set this repo up, or refresh it. You never edit product code in this step. Steps 1 to 5
are the default install, "The safety floor" included; an opt-in below runs only when I pick
it in step 3.

Notes from me: $ARGUMENTS

## One part at a time

When my notes start with one of these words, do that part and no other. With none, do the
whole install. A project changes after it is set up; this is how one part catches up.

| I type | What it does |
| --- | --- |
| `/setup check` | Runs `node ${CLAUDE_SKILL_DIR}/drift.mjs` and shows me its lines. Changes nothing, commits nothing, and ends there. |
| `/setup ci` | In step 2 the `operatari-json.mjs` item and **The checks**; then "CI template"; and "Screenshots" and "Full check" when they are off and the repo has what they need. |
| `/setup rules` | In step 2 `apply-templates.mjs`, `guards.mjs` and the `CLAUDE.md` section; then "Fit files", where the rules for where code goes live. |
| `/setup security` | In step 2 **Risk paths**; "CI template" when `drift.mjs` names a scan (secret, code or package); "Branches and rulesets" as a dry run; the history check below; then run the checks of the `security`, `cicd` and `legal` lines `CHECKLIST.md` already has. Add no lines to it unless I ask. |
| `/setup deploy` | "CD template", and `operatari stranger --init` when nobody has tried to break in. Only when the project deploys. For an app people install, say instead what its release lacks, by the `cicd/desktop-release` skill: installers built by a workflow, a signature, updates, and the version on screen. |

For a part:

- Do step 1's look first, and stop where it says stop. On a repo with no `operatari.json`,
  say that it needs the whole `/setup` once, and ask whether to do that instead.
- Run `drift.mjs` before, and work from the lines that name this part. For each, show me
  what you would change and wait for my yes: these files decide what gets checked and what
  needs me. With nobody to answer, do only what adds a check or keeps more for me, and
  leave the rest in the report.
- When I say one should stay as it is, run `operatari-json.mjs --leave "<id>"` for each of
  its ids (`drift.mjs --json` lists them), so it isn't said again.
- For `/setup security`, look for private files in the history, which the scan on a pull request
  doesn't read: `git log --all --diff-filter=A --name-only --format= -- '*.db' '*.db-*' '*.sqlite*' '*.env*' '*.pem' '*.key' '*.p12' '*.csv' '*.dump' '*uploads/*'`.
  Open none that may hold real people's data. Name what it finds, say whether the repo is
  public (ask me when you can't tell), and never rewrite history: that is mine to decide.
- When the lines of `CHECKLIST.md` don't match its `Stage:`, say which stage they show. Changing
  it is mine, and `drift.mjs` only asks for a break-in test from hardening on.
- The settings script brings every kit default up to date, whatever the part: when its `added`
  or `updated` line names something of another part, such as `riskPaths.money` or a new check, say so.
- For `/setup ci`, when a package scan finds a hole now: one that is high or critical stays a
  failure, and is the first thing to tell me. Any other may be let through by its name, with
  a comment saying why it can wait, and a line in "Next up" to update the package. Never
  turn the scan off, and change no package yourself.
- For `/setup deploy`, ask me four things before writing: where it deploys and with which
  command, which database secret the migration reads, which branches go live, and who approves
  a release. With nobody to answer, write no workflow, and put the questions in the report.
- For `/setup rules`, run `apply-templates.mjs --dry-run` first and show me its lines. The role
  files and the `CLAUDE.md` section say the same rules, so propose both together.
- Run `drift.mjs` again at the end. A line of this part that is still there goes in the report
  with why.
- Work on the branch step 2 says, and commit as step 5 says, `chore(kit): <part> follows the code`.
  The run reads these files from the integration branch, so say that it has to be merged
  there first.

## 1. Look before writing

- Run `node ${CLAUDE_SKILL_DIR}/look.mjs` from the repo root. Exit 1 is a `STOP` line, such
  as a copy full of unsaved files: show me its lines, change nothing, and stop. Exit 2: say
  why, and stop.
  Keep its lines; the steps below use them.
- Find the test, lint, typecheck, format and build commands from the repo's own scripts
  and CI. Run each and record the result; a missing one is recorded as missing, not guessed.
  Install nothing: when the packages aren't there, say so and run none of them.
- Note what exists: `CLAUDE.md`, `AGENTS.md`, `BACKLOG.md`, `CARD.md`, `CHECKLIST.md`,
  `DESIGN.md`, `CONSTRAINTS.md`, `operatari.json`, `.claude/`, CI workflows, a spec or
  roadmap.

## 2. Write the kit, overwriting nothing

- Work on the current branch, unless it's `develop` or the default branch `look.mjs` named:
  then create `chore/kit-setup` (or one with the date, when an earlier setup's is still there), from `develop` when the repo has one. Step 5 commits everything there.
- Every file, opt-ins included: missing is written, identical is left, different is kept
  with the kit's version beside it as `<name>.kit.<ext>` (`comment-report.kit.mjs`). Two
  kinds get no copy: what I fill in (`BACKLOG.md`, `CHECKLIST.md`), and
  `.github/semgrep.yml`.
- Run `node ${CLAUDE_SKILL_DIR}/apply-templates.mjs` from the repo root. It writes
  `BACKLOG.md`, `cards/TEMPLATE.md`, the commands (`card`, `park`, `done`, `handoff`,
  `pickup`, `no-comments`, `plan`), the runner's role files and the guard hook. It leaves the
  commands out when this machine's own copies are current or the repo ignores
  `.claude/skills/`. It replaces an older kit file, and puts a copy beside one I edited; a
  command with one edited file gets copies of all that changed, because its files work together.
  Report its lines.
- Run `node ${CLAUDE_SKILL_DIR}/guards.mjs`: it turns the guard rules on in
  `.claude/settings.json` (no merging, no marking a pull request ready, no push to `main` or
  `staging`).
- Anything else from the kit is copied from `${CLAUDE_SKILL_DIR}/templates/` (the
  `templates/...` paths below), never from memory, in the repo's line endings as
  `${CLAUDE_SKILL_DIR}/eol.mjs` finds them (`detectEol(dir)`, a function to import).
- The "How work is done here" section of `CLAUDE.md`, from `templates/CLAUDE-section.md`
  exactly. With no `CLAUDE.md`, write it. In one that exists, propose the section as a diff
  and wait for my yes; with nobody to answer, write `CLAUDE.kit.md` beside it and put that
  at the top of the report. If `CLAUDE.md` has a "start every task with /rachetari" line,
  tell me.
- `cards/done/.gitkeep`, and `BACKLOG.md merge=union` in `.gitattributes`, so the lines the
  merger appends from each card's "Parked" merge without conflict.
- `.editorconfig`, only when the repo has source files and no `.editorconfig`. Describe the format the files already
  have, from the formatter's config (such as `.prettierrc`) or else the source files:
  indent style and size, final newline, trailing whitespace, and the line endings
  `eol.mjs` finds. Leave out any setting the files disagree on, and reformat nothing.
- From the repo root run `node ${CLAUDE_SKILL_DIR}/operatari-json.mjs`. Don't edit
  `operatari.json` yourself but for the branch flow below; its options are in
  `${CLAUDE_SKILL_DIR}/operatari-json.md`. Exit 1 lists problems; 2 wrote nothing: say why.
- **The checks.** Its `check` lines are what the runner will run on every card, for every
  language in the repo: the root's three and its format and dead-code scripts, then one for each
  other part, run in that part's folder when a card changes it. Run each one now. A card that fails one is stopped, so:
  - One that works differently here (another tool, another folder): set it with
    `--command tests="<command>"` for the root, or `--also "<its name>=<command>"` for a part.
    Checks run without a shell: one that needs `&&` or `*` goes in a script of the repo's.
    A faster form of what you ran in step 1, such as only the changed tests, is right as it is.
  - One that fails: leave it on, and list it at the top of the report with its first error.
  - One this machine can't run, because the tool isn't here: say so, leave it on.
  - A check the repo doesn't have yet: leave it. A later run of this finds it. Use `off` only
    when I say I don't want that check: it stays off for good.
  - A `NO TESTS` or `NO CHECKS` line is code nothing checks. Look for how the repo builds and
    tests it (its README, its CI, a script) and set it with `--also`. When you can't find it,
    ask me; with nobody to answer, put it at the top of the report and in "Next up".
- **Risk paths.** `operatari.json` has general patterns for sign-in, personal data and
  migrations. Find where this repo really keeps them, and add each folder or file the
  patterns miss with `--add-risk-path <glob>`. `drift.mjs --json` lists every file whose name
  sounds like sign-in, money or personal data and that no pattern covers: open each, add the
  ones that are, and `--leave` the ones that only sound like it (a music app's sessions). A
  name is only a hint, so read the code for the rest, and add the file that decides each:
  who is signed in, what a person may see or change, which database user a query runs as,
  what works with a link and no sign-in, what an outside service may call, and what something
  costs. Add what decides, not what shows it: I have to merge every card that touches one, and
  the run builds it with its stronger model. When the patterns cover more than a quarter of the
  source files, say how many, and name the ones you would drop first.
- **Branch flow.** When `look.mjs` said it isn't chosen yet, ask me "develop flow" (cards
  integrate into `develop`, then `staging` and `main`) or "trunk" (cards integrate into
  `main`, each as a PR I merge: the runner never merges into `main` itself). With nobody to
  answer, take the develop flow.
  - Trunk: set `"integration": "main"` and `branches.staging` to `false` in `operatari.json`
    (re-runs keep both). Create no `develop` or `staging`.
  - Nobody there to answer: run `node ${CLAUDE_SKILL_DIR}/operatari-json.mjs --note "branch
    flow not asked yet"`, so the next `/setup` asks. Once I have answered, take that note out.
  - Develop flow: the script already wrote `"integration": "develop"`. When neither origin
    nor this copy has a `develop` branch, say in the report that runs can't start until it
    exists, and give me the branches command from "Branches and rulesets". When there is
    one, say that the setup has to be merged into it before a run sees it.
- Run `node ${CLAUDE_SKILL_DIR}/worktrees.mjs --dry-run`, then without `--dry-run`: it adds
  `.operatari/` to `.gitignore` and `.claude/worktrees/` to `.prettierignore`
  (`${CLAUDE_SKILL_DIR}/worktrees.md`). Keep its `checklist (hygiene):` line; 2: say why.

## 3. Offer the opt-ins

Ask me once, listing each with what it writes; I pick any, all or none. With nobody to
answer, pick the ones that only add files and cost nothing later: the fit files, the
machine baseline, the floorplan map when its plugin is here, and the skills library with
`quality/deslop` alone. Leave the others, and list each in the report with what it would
add. On a re-run, refresh the ones whose files are there without asking.

Branches and rulesets (develop flow) · CD template · Machine baseline · Fit files (`DESIGN.md`, `CONSTRAINTS.md`) · Floorplan map · Skills
library (with `quality/deslop`, which `/done --sweep` runs) · Day and night folders ·
Screenshots of each finished card (only when the repo has UI; say that it adds a minute or
more to every card, and that without it no review sees a screen beside its drawing) ·
Full check of the merged code (only when the repo has a check of the whole app that the
cards' own checks don't run).

Run the picked ones in the order of the "Opt-ins" section. Then run "The safety floor",
which every repo gets: don't ask about it. If my notes say to leave it out, do, and say in
the report that nothing scans this repo.

For the checklist, first run `node ${CLAUDE_SKILL_DIR}/website.mjs --dry-run`. When it finds
a website, or step 1 found one it can't see (such as a Rails or Django site), ask in the
same question: "Can people open some of these pages without signing in, and should search
engines find them?" Say what it found. Skip it when `CHECKLIST.md` already has a `web.` line.

## 4. Seed the backlog

Add to "Next up" in `BACKLOG.md`, in the order you'd do them, one line each: the unbuilt
items of a spec or roadmap you found, then at most ten failing `CHECKLIST.md` lines tagged
`foundation`. Leave out what is already there, in the same words or others. The rest stay in `CHECKLIST.md`, and the line after them says so.
In a repo with no code yet, the first line is "build the first working piece in a session,
not a run (nothing checks it yet), then run `/setup` again", because the checks, the CI and the lines about screens, data and sign-in
all come from the code. Do not draft cards.

## 5. Commit, report and stop

Before the commit, run the repo's formatter on the files you wrote or changed, and no
others, then every check that passed in step 1 again. One that fails now is setup's own
fault: fix it, or take out what broke it.

Commit the files you wrote or changed, each by name, as one commit, `chore(kit): set up the
direction kit`. Never `git add -A`: the unsaved files `look.mjs` counted are mine. Never
push.

Before the report, run `node ${CLAUDE_SKILL_DIR}/drift.mjs`: right after a setup, each line it
still prints is something you left out, so fix it or say why.

Start the report with three short lists: **passed**, **failed** and **skipped** (with why),
for every check and every step. Then tell me: the branch and commit; each language found and
the commands that check it; files written and files placed beside existing ones; repo role
files that differ from the kit's (`operatari run` reads those); whether
`operatari check-card`, which `/plan` runs, is on the path; the branch flow; the opt-ins
picked and not picked; the first three items in "Next up". Then stop. I decide what becomes
a card.

## The safety floor

Always, after the opt-ins, because the checklist reads what they printed: "CI template",
then "Checklist and stage". Its third part needs nothing here: `operatari run` gives its
reviewer a fixed list of problems that always block a merge.

Tell the owner about the last part, for the day the project goes live: run
`operatari stranger --init`, fill in `stranger.json` (it holds names of variables, never
secrets), then `operatari stranger`. It tries what a stranger would: another person's data,
a fake payment, the site by keyboard only. Nothing in its report may say "broke in".

### CI template

Run `node ${CLAUDE_SKILL_DIR}/ci-template.mjs --dry-run` from the repo root, then without
`--dry-run`. It writes `.github/workflows/ci.yml` with steps for every language in the repo, or
the draft `.github/ci.kit.yml`, which GitHub doesn't run, when the repo's own workflow lacks some
of them (`${CLAUDE_SKILL_DIR}/ci-template.md`). With it comes `.github/semgrep.yml`, the code scan's
rules, which cover JavaScript, TypeScript and Python: say so when the repo has another
language. Report the expected monthly minutes when it prints them. Exit code 1 means no known stack,
so no template: say so.

A draft checks nothing until its steps are in the repo's own workflow. Show me the steps you
would copy and where, and ask. After my yes, copy each missing step with what it needs (the
tool's set-up, its cache, the Linux libraries, the `parts` lines of "Scope", and 15 more
`timeout-minutes` for each new language), change nothing else in that file, and delete the draft. `drift.mjs` then no
longer names them. Without a yes, keep the draft and add this line under `cicd`:
``- [ ] copy <the missing steps> from .github/ci.kit.yml into the repo's own CI (cicd) · stage: foundation · check: there is no .github/ci.kit.yml``.

Then run the package scan's command from the workflow once, here, when its tool is installed;
otherwise say that the first PR runs it. If it finds holes, list
them at the top of your report and add each as a line to "Next up": the first PR will fail
on them. Change no package yourself.

### Checklist and stage

Run this one last: it reads the lines the other scripts printed.

The checklist is `CHECKLIST.md`, one line per thing that must stay true, in fifteen
sections that are always there. If it's missing, write it from `templates/CHECKLIST.md`,
which also shows the line format. In a repo with no code yet, write only the starter lines
below, and give each section without one `- n/a: no code yet`: the next `/setup` fills them.
Otherwise fill it:

- **Lines.** Read `templates/sections.md`. From each section, keep the controls that
  apply to this repo's stack and type, judged from their titles and what step 1 found: a
  control about UI, a database, a deployed service or a public site applies only when the
  repo has one. Write each as a line that leads with its id in backticks, then its title.
  Add the starter lines under their sections, without an id: it builds (development);
  tests exist and pass (testing); lint and typecheck are clean (quality); CI runs them on
  PRs (cicd); no secrets in the repo (security); dependencies are locked (hygiene); the
  README says how to run it (documentation). Five more starter lines keep slop out, each
  with the check it names:
  - lint fails on unused code (quality): the linter's resolved config, such as
    `eslint --print-config` on a source file, has its unused-vars rule at `error`.
  - complexity and file-length limits are set (quality): the resolved config has
    `complexity` and `max-lines` at `error`, or the stack's equivalent.
  - typecheck is strict (development): for TypeScript this is the catalog's
    `dev.typecheck.strict` line, so keep that one and don't write a second.
  - a dead-code check runs (quality): for JS and TS, knip is in a `package.json` script
    and in CI, and you run it.
  - `/done` runs the comment report (quality): `done/SKILL.md` calls `comment-report.mjs`,
    and the script is beside it, in the repo's `.claude/skills/` or else in
    `~/.claude/skills/`.

  A starter line and a catalog line that say the same thing (tests, lint, typecheck, the
  lockfile) are one line: the catalog's, with its id, tagged `foundation`.
- **Script lines.** Add the worktrees script's `checklist (hygiene):` line from step 2
  under `hygiene` as it printed it. Under `hygiene`, the `repo.branch-protection` line is
  the branches script's `checklist (hygiene):` line, as it printed it, in place of the
  catalog's title and check; with trunk, or when branches weren't picked, it is
  `[ ] unchecked:` saying so. On a re-run, replace those lines' text with the new one,
  keeping my stage tag.
- **Website lines.** From the repo root run `node ${CLAUDE_SKILL_DIR}/website.mjs`. It adds
  the search-engine and AI-search lines to a repo with a website and nothing to any other.
  When I said the pages aren't public, run it with `--private` instead; when it's a site the
  script can't see, with `--public`. With nobody to answer, run it plain, and say in the
  report that `--private` takes the lines out again. Its lines start unchecked: run the
  checks you can, and drop one that can't apply with `- n/a:` and its id.
- **Stages.** Tag each catalog line `· stage:` from the phase-to-stage table at the top of
  `sections.md`, and each starter line `foundation`. The tag is mine to change after that.
- **Checks.** Every line names its check after `· check:`. The rule, with no middle:
  - **Checked by a command:** the check is a command you can run now. Run it and mark the
    line pass `[x]` or fail `[ ]`. That a file is there, such as a LICENSE, is such a
    command; a tool passes only when CI or the repo's own scripts run it.
  - **Unchecked:** no command can decide it (most `manual` and `reviewed` controls, and the
    attack lines whose check is "person" or "floor"), or it can't run on this machine. Mark it
    `[ ] unchecked:` with what a person should look at, or what it needs to run, as its
    check. Never mark it passed.
  - **A tool that exists but is not wired into CI is a fail, not a pass and not
    unchecked.** Example: knip is installed and passes when you run it, but no CI step or
    script runs it: the line is `[ ]` (fail), and its text says "not run in CI".
- **n/a.** A section where nothing applies keeps its heading and gets one `- n/a:` line
  saying why. Take that line out when the section gets its first real one.
- **Re-runs.** Keep my lines and my edits, stage tags included, and only update results.
  When a line of mine without an id says what a catalog line says, put that id at the front
  of mine instead of adding a second.
  Add new lines at the bottom of their section, marked `new`. Never add a catalog id
  that's already in the file, on any line, `n/a` ones included.
- **An old checklist.** If `BACKLOG.md` still has a "Repo checklist" section, move its
  lines into `CHECKLIST.md` as they are, each under the closest section, adding
  `· stage:` before its check, from the group it sat in. Then replace that section, heading
  included, with the one line `The checklist is in [CHECKLIST.md](CHECKLIST.md).`
- **Proposals.** A `[checklist]` line parked in a card arrives in `BACKLOG.md` via the
  merger, from the card's "Parked", and stays there as a proposal for me. Don't move it
  into `CHECKLIST.md`.

Print a table of the pass, fail, unchecked and n/a counts for each section.

Then state the stage: the lowest stage with a failing line, read from the lines' stage
tags. Write it on the `Stage:` line at the top of `CHECKLIST.md`, as
`Stage: <name> — decided by <the lines that decide it>`, and fill in the line below it,
``Last `/setup`:``, with today's date and the branch. Report the stage and why, and the
count of passing, failing and unchecked lines.

## Opt-ins

### Branches and rulesets

Develop flow only. Run `node ${CLAUDE_SKILL_DIR}/branches.mjs --dry-run` from the repo root
and show me what it would create on origin and GitHub. Run it without `--dry-run` only on
my yes. With nobody to answer, do the dry run although this opt-in isn't picked: say that
nothing was created, and tell me to apply it with
`node ${CLAUDE_SKILL_DIR}/branches.mjs` from the repo root. It creates missing `develop`
and `staging` branches and applies the rulesets where GitHub enforces them, and never
changes one that's there (`${CLAUDE_SKILL_DIR}/branches.md`). The `PR and green ci`
ruleset needs a check named `ci`, which the CI template adds. Keep its
`checklist (hygiene):` line for the checklist. Exit code 1 means a gap that line names; 2
means it stopped: say why.

### CD template

Run `node ${CLAUDE_SKILL_DIR}/cd-template.mjs --dry-run`, then without `--dry-run`. It
writes a workflow only when the repo deploys (`cd.yml`, or the draft `.github/cd.kit.yml`, which
GitHub doesn't run, when one of the repo's own deploys already: copy what that lacks as for CI; `${CLAUDE_SKILL_DIR}/cd-template.md`). It deploys `staging` and
version tags, so with trunk, say that its staging job won't run. When it wrote one and the
checklist was picked, add this line under `cicd`:
``- [ ] create the staging and production environments, with required reviewers on production where GitHub has them, and deploy secrets on the environments only (cicd) · stage: hardening · check: gh api repos/<owner>/<repo>/environments``.

### Machine baseline

Run `node ${CLAUDE_SKILL_DIR}/baseline.mjs --if-missing`. It measures this machine into
`~/.operatari/machine.json` only when that file is missing (`${CLAUDE_SKILL_DIR}/machine.md`);
report what it printed, and say in the report that this writes `~/.operatari/machine.json`,
a file outside the repo in my home folder that is never committed (`baseline.mjs --help`
lists its options).

### Floorplan map

Run the floorplan skill (the `floorplan` plugin's `/floorplan`). It writes only
`floorplan/`, which `.gitignore` already covers. If the plugin isn't installed, say so and
carry on without it. Which mode depends on the repo:

- Existing repo (it has product code): ask floorplan to build the map, so later sessions
  can look things up before searching the code.
- New repo with no code: if there's a product document (a PRD, a spec, `docs/prd.md`), ask
  floorplan for a blueprint, which drafts `floorplan/plan.json` from it, so `/plan` starts
  from a shared picture of the parts. With no document, skip it and say so.

Never write `plan.json` or the map yourself.

### Skills library

Cards don't need this: `/plan` names the skills each card needs and copies those in. This is
for skills I want in every session here. Show me `~/.claude/kit-skills/INDEX.md` and ask
which. Copy those into the repo's `skills/`, and always copy `quality/deslop` into `skills/quality/deslop/`
as well, whatever areas I pick, because `/done --sweep` runs it. List everything copied in
`skills/INDEX.md`. If the library isn't installed on this machine, say so, say that deslop
wasn't copied and `/done --sweep` will skip it, and carry on without it. Without this
opt-in, `/done --sweep` skips deslop too: say so in the report.

### Fit files

Only if they're missing, with one exception: the two sections below. If the floorplan
opt-in drew a map, start from `node floorplan/query.mjs overview` (its parts, flows and
file descriptions) and read the code only to confirm what the map says. Read the code and
write down what it already does, not what it should do: `DESIGN.md` (tokens, components,
layout and naming patterns) and `CONSTRAINTS.md` (dependencies policy, error handling,
test style, what must not change). Mark each one you write `Status: draft, written by
/setup` at the top.

In a repo with no code, skip both files and say so.

Write `DESIGN.md` only when the repo has UI. Without UI, skip it: don't write a
placeholder or a "no UI" version, and say in your report that you skipped it and why.

End every `CONSTRAINTS.md` you write with two sections, copied as they are: `## Structure`
from `templates/CONSTRAINTS-structure.md`, then `## Slop` from
`templates/CONSTRAINTS-slop.md`. Their lines are defaults for me to edit for this repo.
When `CONSTRAINTS.md` already exists without one of those headings, show me the missing
section appended to it as a diff and wait for my yes, as for `CLAUDE.md`. If nobody is
there to answer, write what is missing to `CONSTRAINTS.kit.md` beside it and say so. Never
change a section whose heading is already there.

### Screenshots

Off unless I pick it, because it takes time on every card. When a card merges, opens a PR
or stops for me, the runner runs one command that saves pictures of the screens, and the
shell shows them. A card that changes a screen is also pictured before its review, and one
that shows an error page or an empty page goes back to its builder. They stay on this machine,
in `.operatari/shots/<card>/`.

- Use the repo's own screenshot command when it has one that can write its `.png` files to
  the folder named by `OPERATARI_SHOTS_DIR`. Otherwise, when the repo already has
  Playwright, write a short `scripts/card-shots.mjs`: it starts the app on test data, opens
  the main screens at the size the app is made for, and saves one named picture of each.
  Without Playwright, leave this off and say what is missing. Never add a dependency for it.
- Run it once with `OPERATARI_SHOTS_DIR` set to a temporary folder. Tell me how long it
  took and show me the pictures before you turn it on.
- Turn it on with `node ${CLAUDE_SKILL_DIR}/operatari-json.mjs --screenshots "<command>"`,
  and tell me that `--screenshots off` turns it off.

### Full check

A card is checked for what it changes, so a card that breaks another screen can pass. With
this on, a run also runs the whole app's check on the merged code, every five merges and at
the end, and tells me at once when it fails.

- Use the command that runs every end-to-end test or the longest check the repo has. When
  there is none, leave this off and say so. Never write one here: that is a card.
- Run it once. It has to pass, start and stop what it needs by itself, and end within 20
  minutes. Tell me how long it took. If it fails today, show me what fails and leave it off.
- Turn it on with `node ${CLAUDE_SKILL_DIR}/operatari-json.mjs --full-check "<command>"`,
  and tell me that `--full-check off` turns it off.

### Day and night folders

Write `days/DAY.md` (from `templates/days/DAY.md`, the template for `days/<date>.md`, the
day doc `/plan` reads) and `nights/` (with a `.gitkeep`), where run reports go.

## Re-runs and `--update`

A re-run is the same steps: each script leaves what is current and prints what it changed, so
a second run with nothing new changes nothing. `--update` means the same. This machine's copy
of the kit is refreshed with `node install.mjs --update` in the Operatari folder; I run that.

For each `.kit` copy `apply-templates.mjs` prints, when the checklist is there, add under
`hygiene`: ``- [ ] merge <name>.kit.<ext> into <name>.<ext> (hygiene) · stage: building ·
check: no `*.kit.*` file is left outside .git``.

Lines marked `new` in this run don't count for the `Stage:` line: new questions are not work
that got worse. Say in the report what the stage is with them.
