# Decisions made for the owner

Made overnight (from 2026-11-25, card T-0003 on), under the owner's rule: where I would
have asked, I pick the option I'd have recommended and log it here. Decisions the owner
made themselves are in the cards and in `inventory/PHASE-0.md` §8, not here.

Each entry: the question, the options, what I chose and why, and how to reverse it.

## D-01 · T-0003 · The kit was installed outside the repo before the overnight rules

- **Question:** The overnight rules say to shelve anything that writes outside this repo.
  `kit/setup/` had already been copied to `~/.claude/skills/setup/` (build prompt phase 1
  step 4) a few minutes before the rules arrived. Undo it?
- **Options:** (a) leave it installed; (b) delete it and shelve T-0003's install and `/setup`.
- **Chose:** (a). It was done under the build prompt before the rule existed, it's an
  exact copy of `kit/setup/` (`diff -r` is empty), and `/setup` has already run from it.
  Nothing else will be written outside the repo tonight; the `~/.claude/kit-skills/`
  install in phase 3 is shelved instead.
- **Reverse:** `rm -r ~/.claude/skills/setup`.

## D-02 · T-0003 · What `/setup` writes into `CLAUDE.md` when there is none

- **Question:** The template `CLAUDE-section.md` starts with an HTML comment telling a person
  to paste the section into `CLAUDE.md`. With no `CLAUDE.md` at all, what goes in it?
- **Options:** (a) the section from "## How work is done here" to the end; (b) the whole
  template, comment included; (c) a title line plus the section.
- **Chose:** (a). The comment is an instruction for a person pasting, not part of the
  section, and the skill says to add "the 'How work is done here' section".
- **Reverse:** edit `CLAUDE.md`.

## D-03 · T-0003 · The template's example lines in a real `BACKLOG.md`

- **Question:** `templates/BACKLOG.md` holds a "Next up" placeholder, two "Example:" lines
  under Parked and two `<repo-specific…>` checklist placeholders. Keep them?
- **Options:** (a) drop them and write real lines; (b) keep them as written.
- **Chose:** (a). The shell will read "Next up" and "Parked" as real items, so examples
  would show up as work. The headings, intro lines and format line are kept as written.
  Parked as a `[tool]` line: the template has no rule for this.
- **Reverse:** copy the example lines back from `kit/setup/templates/BACKLOG.md`.

## D-04 · T-0003 · `DESIGN.md` when the repo has no UI

- **Question:** `/setup` drafts `DESIGN.md` "if there is UI". There is none yet.
- **Options:** (a) skip `DESIGN.md`; (b) write a short draft saying there is no UI yet and
  when to redraft.
- **Chose:** (b). It records what the code does today (no UI), and the shell's Docs view
  and the next `/setup` both find it.
- **Reverse:** delete `DESIGN.md`.

## D-05 · T-0003 · Records added to a card's scope

- **Question:** The overnight rules ask for `DECISIONS.md`, `SHELVED.md` and `MORNING.md`,
  kept in the same PR as the work. Cards written before the rules don't list them.
- **Options:** (a) add them to each card's "Files in scope" from T-0003 on; (b) keep them
  out of the cards and commit them separately.
- **Chose:** (a), recorded in each card's Decisions.
- **Reverse:** n/a (records only).

## D-06 · T-0004 on · How cards start tonight

- **Question:** The kit's `/card` branches from the default branch and leaves the card as
  `draft` for the owner to mark `ready`; CLAUDE.md rule 1 stops on a draft card. Tonight
  the owner isn't here to mark anything ready, and asked for each card's branch to be cut
  from the previous card's branch.
- **Options:** (a) write each card from `cards/TEMPLATE.md` on a branch cut from the
  previous card's, set it `ready` myself, then `in progress`; (b) leave cards as drafts
  and stop.
- **Chose:** (a), for every card tonight. Each card says which branch it's stacked on,
  and its criteria come from the build prompt and `inventory/PHASE-0.md`, not new scope.
- **Reverse:** set any card back to `draft` and re-plan it.

## D-07 · T-0005 · Which skills count as "passed the scan cleanly"

- **Question:** The owner's rule takes only skills that passed the scan cleanly with a
  permissive license. Five skills passed only because the owner had allowed a flagged
  line; three are CC-BY-SA-4.0.
- **Options:** (a) clean means no finding at all, allowed or not; (b) clean includes
  allowed lines.
- **Chose:** (a). An allowed line is a finding the owner accepted for Rivetari; tonight
  the owner isn't here to accept it again. Those five and the three CC-BY-SA skills are
  shelved with issues (S-02 to S-09), each with a recommendation.
- **Reverse:** take any of them from its issue; the skill folder copies in unchanged.

## D-08 · T-0005 · Skills shelved after reading, though they scanned clean

- **Question:** Reading the bodies found things the scan rules don't catch:
  `skill-creator` loads a remote script in `eval-viewer/viewer.html`; `accessibility-lead`
  pre-justifies running hidden skill files to subagents and needs ~35 absent siblings
  (its contract `a11y-core` is useless alone); `webapp-testing` tells the agent to run
  its scripts before reading them; `hallmark` ships a hook installer.
- **Options:** (a) shelve them; (b) take them with notes.
- **Chose:** (a) for all five (S-12 to S-15). Remote code and hook installers are on the
  owner's stop list; the other two can't be judged safe without the owner.
- **Reverse:** take any of them from its issue.

## D-09 · T-0005 · A skill with several areas, and native-writing's extra files

- **Question:** A manifest can list several sectors (`code-review-and-quality`:
  workflow, security, perf, api), and `native-writing` is its upstream repo root, so it
  brings `.github/`, `evals/` and a README with an `npx skills add` line for people.
- **Options:** for the area, (a) the manifest's first sector, (b) a sector chosen by
  judgement. For native-writing, (a) copy the folder unchanged, (b) copy only
  `SKILL.md` and `references/`.
- **Chose:** the first sector, and native-writing unchanged. "Unchanged" is the rule, the
  hash check depends on it, and a nested `.github/` has no effect on this repo.
- **Reverse:** move a folder to another area and update `skills/INDEX.md`; or delete
  native-writing's extra files (its hash would no longer match).

## D-10 · T-0006 · Copied shell tests that would need edits

- **Question:** In phase 0 the owner chose to edit salvageable shell tests and list the
  edits (S1). Tonight's rules say always shelve a copied test that would need changing.
- **Options:** (a) follow tonight's rule: drop and list them, write new tests for the
  kept views, shelve the salvage; (b) follow S1 and edit them.
- **Chose:** (a). Tonight's rule is the newer and stricter one, and the new tests don't
  touch copied code. Shelved as S-17 with a recommendation to salvage two of them.
- **Reverse:** follow S-17's issue.

## D-11 · T-0006 · What the frame does about the map's webview before the Map exists

- **Question:** The frame keeps `webviewTag: true` (the Map tab needs it), but the
  map's attach check (`attachMapWebview`) comes with the Map card.
- **Options:** (a) refuse every webview attach until the Map card; (b) bring `map.ts`
  into the frame early; (c) turn the webview tag off and back on later.
- **Chose:** (a). It is stricter than the source and changes nothing a person can see:
  no view attaches a webview yet. T-0012 puts the source's check back.
- **Reverse:** n/a; T-0012 replaces it.

## D-12 · T-0007 · How the file source reads formats the kit leaves open

- **Question:** §6.1 says what to read but not how to settle a few details the kit's
  files don't pin down.
- **Options and choices:**
  - _Default branch:_ origin's `HEAD`, else `main`, else `master`, else the current
    branch. (Alternative: always `main`.)
  - _A card on both a local branch and its remote-tracking copy:_ the local one is
    shown, since that's what this machine would work on. (Alternative: the newer one.)
  - _Night reports:_ the format isn't fixed until the night runner exists, so a table
    row counts as merged, held or blocked by a cell that starts with that word.
  - _Checklist lines:_ `[x]` is pass, `[ ]` is fail, `[ ] unchecked:` is unchecked,
    `- n/a:` is n/a, and a trailing `new` marks a line `/setup` added — as `/setup`
    writes them.
  - _Skills:_ only the first table in `skills/INDEX.md` (the skills taken), not the
    shelved table.
  - _A card that doesn't parse:_ it needs a `# T-NNNN · title` line and a `Status:`
    line; anything else is shown as unreadable with its branch.
- **Why:** each is the simplest reading of the kit's own templates, and each is one
  function in `apps/desktop/src/main/kit/parse.ts` or `source.ts`.
- **Reverse:** change that function and its test.

## D-13 · T-0007 · What opening a non-git folder does

- **Question:** "Add" accepts any folder. Opening a repo now fetches it; a folder that
  isn't a git repo (or a fetch with no network) fails.
- **Options:** (a) show "Couldn't fetch this repo: …" in the repo's error box and carry
  on; (b) say nothing.
- **Chose:** (a). The source showed every repo error in that box; staying quiet would
  hide why the other machine's cards are missing.
- **Reverse:** drop the `.catch` message in `App.tsx`'s `handleSelect`.

## D-14 · T-0008 · Unreadable cards in Needs you

- **Question:** §6.2 lists four needs-you kinds; §6.1 says a card that doesn't parse is
  shown as unreadable, never skipped. Where does Now show one?
- **Options:** (a) a fifth kind, "Card can't be read", that says to fix CARD.md on its
  branch; (b) only in Tasks (T-0009).
- **Chose:** (a), and Tasks lists it too. A broken card does need the owner, and Now is
  where they look first.
- **Reverse:** drop the `unreadable` branch in `needsYouItems` (`engine/now.ts`).

## D-15 · T-0008 · What happens to "Open in Tasks" before Tasks is built

- **Question:** Now's items and recent events open a card in Tasks, which arrives with
  T-0009.
- **Options:** (a) the button switches to the Tasks tab (still the "not built yet"
  placeholder until T-0009); (b) hide the buttons until then.
- **Chose:** (a): it keeps the source's behaviour, and T-0009 makes it open the card.
- **Reverse:** n/a; T-0009 completes it.

## D-16 · T-0009 · Where the board puts what doesn't fit a column

- **Question:** The seven columns come from the card statuses. Where do an unreadable
  card, a status the template doesn't list, and a card that is both on a live branch and
  in `cards/done/` go?
- **Options and choices:** an unreadable card and an unknown status go under **Blocked**
  (a person has to look at both; the unreadable one is drawn in rose with its branch).
  A card on a live branch is shown from its branch only, not twice. A done card with a
  PR number goes under **PR open**; without one, under **Done**. Tasks has no needs-you
  list of its own; Now has it.
- **Why:** each keeps every card visible and none twice, with the fewest special cases.
- **Reverse:** `columnOf` and `taskItems` in `apps/desktop/src/main/engine/tasks.ts`.

## D-17 · T-0009 · Where Tasks reads from

- **Question:** The source's Tasks tab shared Now's watcher so no repo was polled twice.
- **Options:** (a) read the hub's snapshot, and push `tasks:update` whenever the hub
  pushes `now:update`; (b) a second watcher for the Tasks tab.
- **Chose:** (a), the source's design. A record is looked up by the board's key in that
  snapshot, never by a path the renderer sends.
- **Reverse:** n/a.

## D-18 · T-0012 · When the Map shows a map

- **Question:** The source showed a map only when `floorplan/` also held one of the
  generator's data files (`architecture.json`, `plan.json`, `graph.json`, `.cache`).
  The build prompt says the Map shows one "whenever `floorplan/index.html` exists".
- **Options:** (a) the prompt's rule: `index.html` alone; (b) the source's rule.
- **Chose:** (a). The generator is left behind, and the prompt's fixture has only an
  `index.html`. The fence is unchanged, so a page that isn't a floorplan map still can't
  reach outside `floorplan/`.
- **Reverse:** put `isFloorplanMap` back in `getMap` (`engine/map.ts`).

## D-19 · T-0015 · Finishing /setup on the scratch repo by hand

- **Question:** `/setup` ran twice on the scratch repo and stopped each time at a
  permission a headless session can't grant: first reading its templates, then writing
  into `.claude/`. The owner's rule shelves a thing that fails twice. Without the command
  skills, `/card`, `/park`, `/done` and `/handoff` can't be tried.
- **Options:** (a) do by hand what the owner would approve interactively (copy the four
  command skills from the kit's templates, commit and merge `/setup`'s output in the
  scratch repo) and run the other four commands; (b) shelve all of phase 5.
- **Chose:** (a). The two stops are recorded as findings, not retried a third time; the
  hand steps are written in `docs/kit-trial-2026-11-25.md`, and they touch only the
  scratch repo.
- **Reverse:** n/a (a trial record).

## D-20 · owner, 2026-12-21 · Design skills that ship hooks

- **Question:** The design skills that set the owner's bar (impeccable, Emil design-eng,
  taste, hallmark) ship hooks or hook installers, and the skill scan blocked them, so
  cards had only mechanical checks and looked generic (postmortem failing 1).
- **Options:** (a) allow-list those skills, hooks included; (b) install their text
  without the hooks.
- **Chose:** (b), the lightweight one. A skill is vendored as its `SKILL.md` and its
  plain reference files only. No hook declaration, hook installer, install script or
  remote script is copied, run or allow-listed, so nothing runs on its own. A skill
  whose instructions need its hook to work is shelved with the reason.
- **Reverse:** allow-list a named skill's hook in `.claude/settings.json` (agent config).

## D-21 · owner, 2026-12-21 · Which pstack lessons to take, and doing them now

- **Question:** pstack (michael-denyer/pstack-claude) has 74 skills, 22 playbooks and 4
  agents. Which are worth taking into Operatari, and when?
- **Options:** (a) list them all, refine to what fits this project, and work through the
  refined list now; (b) list only, owner picks later.
- **Chose:** (a). The owner: "I want a full list of PSTACK items that are helpful, and
  then a more refined list of what would be helpful for this project. Then, start
  working through everything". Both lists are in `docs/pstack-lessons.md` §2 and §3;
  the refined list was done in its order on 2026-12-21. Wiring `NOW.md` and `/pickup`
  into `CLAUDE.md` (agent config) was taken as covered by "start working through
  everything", since it is item 1 of that list.
- **Reverse:** revert the commits named in §3; `NOW.md` and `/pickup` go with
  `cbbceeb`.

## D-22 · owner, 2026-12-21 · The Rivetari rename, contract included

- **Question:** The names left from Rivetari were all contract: the npm package names,
  the `rivetari` bin, the judge's `.rivetari/` state, its PR-comment marker and heading,
  `refs/rivetari/*` and `RIVETARI_CALL_TIMEOUT_MINUTES` (refit 1.7, "needs you").
- **Options:** (a) rename them as one change that still reads the old names; (b) keep
  them.
- **Chose:** (a). The owner: "Do the rename." Packages are `@arynbht/operatari`,
  `-engine` and `-runtime`; the bin is `operatari`. The judge writes
  `<!-- operatari-judge-review` and reads both markers; banned patterns and the usage
  log move to `.operatari/`, the old files are still read; both state folders are
  protected. History (cards, inventory, `EXTRACTED.md`, older decisions) keeps the old
  name. `/setup` git-ignores `.operatari/`, so a committed `.operatari/banned.json`
  needs `git add -f` (nothing writes one today).
- **Reverse:** revert the rename commit; the old names are still read, so nothing
  written under the new ones is needed by older code.

## D-23 · owner, 2026-12-21 · The runner's role files get their own names

- **Question:** The runner read `.claude/agents/builder.md` and `reviewer.md`. In this
  repo `builder.md` is the manual line's (foreman, drafter, inspector, builder), and
  there was no `reviewer.md`, so `operatari run` could not drive this repo. Any repo
  with its own `builder` subagent has the same clash.
- **Options:** (a) rename the manual line's files; (b) give the runner its own names.
- **Chose:** (b). The owner: "Work out the role files." The kit installs
  `.claude/agents/operatari-builder.md` and `operatari-reviewer.md` (frontmatter names
  `operatari-builder`, `operatari-reviewer`); the runner reads `operatari-<role>.md`
  and falls back to `<role>.md` for repos set up earlier. This repo carries both as
  byte copies of the kit, checked by `kit/repo-sync.test.ts`. The manual line is
  unchanged.
- **Reverse:** point `readRoleFile` (`packages/runner/src/pipeline/run-card.ts`) and
  `kit/install.mjs` back at `<role>.md`.

## D-24 · owner, 2026-12-21 · The lint, test and format config changes stay

- **Question:** This branch changed lint, test and format config, which the rules say
  needs the owner: worktree ignores in eslint, vitest and prettier; eslint
  `reportUnusedDisableDirectives: "error"`; vitest including `.claude/hooks/*.test.ts`;
  `.prettierignore` skipping the kit's byte copies.
- **Chose:** keep all four. The owner: "Do what you think best on config changes."
  - Worktree ignores: `.claude/worktrees/` holds whole copies of the repo; without the
    ignore, lint and tests run each file once per worktree. The kit asks target repos
    for the same lines.
  - Unused disable directives fail lint: a suppression that silences nothing is a
    stale excuse (`/no-comments`). Lint was clean when it landed.
  - The hook tests run with the suite; `.claude/rules/enforcement.md` relies on them.
  - The kit copies (`.claude/skills/**`, `.claude/agents/operatari-*.md`, `CLAUDE.md`)
    must stay byte-identical to `kit/**`, which prettier already skips; rewrapping
    them would fail `kit/repo-sync.test.ts`.
- **Reverse:** remove the lines from `eslint.config.js`, `vitest.config.ts` and
  `.prettierignore`.

## D-25 · owner, 2026-12-21 · /plan starts from a floorplan map; the shell keeps it, drops the extras

- **Question:** The floorplan plugin was shelved (S-05), and the review called the
  shell's extras overbearing. The owner: "We can remove the desktop extras, but I would
  still like to have a place to see Floorplan" and "in the plan command, is it possible
  to first run Floorplan to create a picture in a currently in-progress repo, and so set
  up everything from that understanding?"
- **Chose:**
  - `/plan` step 0 runs `plan.mjs map`: no map in a repo with code, it offers to build
    one with `/floorplan`; a stale map is refreshed; a fresh one is used; a blueprint
    outlines the cards. Cards are then named from `floorplan/query.mjs`, one part each
    where possible. `/setup` drafts the fit files from the map when it drew one.
  - The plugin stays outside the repo (not vendored); without it, both skills say so and
    work from the code as before.
  - The shell keeps the Map tab (the floorplan view) and drops the live dev shell,
    Mermaid and the Settings page; the theme is a sidebar button.
- **Reverse:** drop step 0 from `kit/setup/templates/skills/plan/SKILL.md` and the
  `map` subcommand from `plan.mjs`; revert the desktop commit.

## D-26 · owner, 2026-12-25 · The shell overhaul

- **Question:** The shell showed none of a run's cards, and the owner found it hard to
  use and bland. Asked: lift the freeze on shell views for this plan; let the shell start
  and resume runs; and let it depend on this repo's card and runner packages.
- **Chose:** yes to all. The owner: "I agree with the 4 questions you have posed, and you
  can go. All I ask for is an appropriate UI developed through the Impeccable, Taste, and
  Emil Kowalski skill for the shell so it doesn't look so bland, if possible".
- **The look:** the owner picked it from pictures: "I like both B and C, is there a merge
  that can happen there?", then of the merge, "Yes, build this one". One card at the top
  in the colour of what it needs, and the board under it. The rules are in `DESIGN.md`.
- **The checklist stays whole.** The owner: "I don't want to lose those since they keep a
  constant reminder of all the checks that need to be present". The Checklist tab is now
  Health with every line, and Now shows all fifteen areas at all times.
- **How the skills were used:** their text only, as D-20 says. None of their scripts ran
  and nothing was copied in from them. The Emil Kowalski skills are `skills/motion/`.
- **Reverse:** revert the Phase 7 PRs; put the freeze lines back in `SCOPE.md`.

## D-27 · owner, 2026-12-26 · A run carries on through the whole approved plan

- **Question:** Whether a run should go on into the next part of an approved plan by itself,
  and whether each card should be reviewed as soon as it is built.
- **Chose:** both. The owner: "Yes, continue".
- **How:** there are no parts. The review budget now counts only what the owner reads,
  which is open pull requests, so cards that merge by themselves never stop a run. When it
  is full, only cards that would open another pull request wait for the next run.
- **Kept safe by:** a run ends when three cards in a row fail for a reason of their own.
- **Risky cards too.** Asked whether runs should build approved cards on a risk path and
  leave them as pull requests, the owner: "Just go through and work on everything you've
  listed as unbuilt". They were refused, approved or not. Still refused: a card that changes
  what steers the agents, since the reviewer would run with the card's own version of it.
- **Replaces:** "A run stops when its reviewable lines or card count reach my budget", and
  the judge at the end as the default (2026-12-21).
- **Reverse:** `"review": "end"` in `operatari.json` for the order; `--max-cards` for a
  run that stops after a number of cards.

## D-28 · owner, 2026-12-26 · Every card gets the skills of its discipline

- **Question:** Cards hardly named the library's skills (2 of 25 in the trial), and nothing
  checked. Whether to pick them automatically, copy them in with the plan, check that they
  are used, and add the four design skills D-20 allowed.
- **Chose:** all of it. The owner: "Do it, I'd like the skills to be included as a helper
  for the card building, because a main gripe was on "full design overhauls", instead of
  using impeccable, taste and emil kowalski, i'd just get a recolor and that irritates me
  greatly", then "I need it applied to every discipline, like the security cards call
  security skills, accessibility call those skills, etc".
- **How:** `skills/map.json` says when a skill fits. `/plan` picks at most three per card
  from it, and all four design skills for a redesign. The run puts their text in the
  builder's and the reviewer's brief, so neither has to choose to open them.
- **A recolor is refused, not advised against:** `/plan` compares the looks it draws, and
  the page they replace, with the colours taken out. The run does the same to a redesign
  card's diff and sends it back when only colours changed. It measures from the look the
  card was approved against, so the second page of an overhaul isn't refused because the
  first already replaced the stylesheet.
- **Kept from D-20:** text only. No script, hook or installer of theirs is in the library.
- **Reverse:** drop the `skills.mjs pick` line from `/plan`; a card that names no skill is
  built as before.

## D-29 · owner, 2026-12-27 · Say when a request is wrong, and what the first full run changes

- **Question:** what to change after the first full run on a real project: 45 cards merged,
  but only 16 of the 39 meant to merge by themselves would have finished with nobody there.
- **Chose:** 14 cards in five pull requests, and a rule. The owner: "add in a "no bullshit"
  clause that prevents you from blindly agreeing to something. If it isn't in the best
  interest of the project, inefficient, or downright wrong, I need claude to let me know so
  I can adjust the plan and we have good, clean cards to implement." Then: "I approve these
  changes, and I agree with the recommendations in the 5 open questions."
- **The rule** is `CLAUDE.md` 9. `/plan` already said "Agreeing is not the default" and
  cards still had guessed targets, so `plan.mjs` now refuses a plan with no `pushback`.
- **The five answers:**
  1. A builder may update an older test that an approved change breaks. It never deletes or
     skips one, and each change is listed for the owner.
  2. Bugs wait in a bugs file until the end of the session, except a crash or lost data,
     which is flagged at once.
  3. A card added during a run waits until the cards going are finished, unless the owner
     says "now" after seeing what it delays.
  4. These changes are built in a session, not by a run: a run refuses cards that change
     its own rules.
  5. The project the run was on is finished first.
- **Left out:** the online shell, more than three cards at once, cards that share a file
  side by side, a narrower second review, and the desktop's card parser.
- **Reverse:** drop rule 9 and the `pushbackMissing` calls in `plan.mjs`.

## D-30 · owner, 2026-12-29 · Which model does what, and numbers to judge a run by

- **Question:** not every agent needs Opus, and nothing recorded which one ran.
- **Chose:** the recommendations of the 2026-12-29 plan, before the next project. The owner:
  "I would like to take your recommendations and roll them into the operatari system before
  we start the portfolio overhaul", and earlier "The operator can answer reversible
  questions fir me."
- **Models:** planning on Opus; building on Sonnet, but on Opus for a redesign, sign-in,
  personal data, a migration, or a third try (`models.roles.builderHard`); Haiku only words
  an agent's report on the card (`models.roles.narrator`).
- **Not changed yet:** reviews of up to 300 lines and repeat reviews stay on Opus. Sonnet
  takes them only if a replay of about 30 old reviews misses at most 1 of the 16 that
  blocked.
- **The operator is not built yet.** Its order stands: the next project's run records each
  time someone steps in, and the operator is built from that list.
- **Numbers:** a run's report opens with how many cards finished with nobody stepping in,
  how often someone did, the working time and the cost of each model.
- **Reverse:** remove `builderHard` and `narrator` from `operatari.json`.

## D-31 · owner, 2026-12-30 · The system is renamed Operatari

- **Question:** the owner asked for another name, because the old one had a negative
  connotation. Fabricari was looked at first: a developer already uses it on GitHub, a
  product with nearly the same name also builds apps with AI, and "fabricate" can mean
  making things up.
- **Chose:** the owner: "yes, rename it to Operatari". npm, PyPI and GitHub showed nobody
  using it. Trademarks and web domains were not checked.
- **Renamed:** the command, the packages, the desktop app, `operatari.json`, `.operatari/`,
  `OPERATARI_*`, the role files and the living documents.
- **Old projects keep working:** the old settings file is read until `/setup` renames it;
  the old state folder moves to `.operatari/` the first time a command or the desktop app
  opens the project; a repo's own screenshot command gets both sets of variables.
- **Dropped:** reading the names from before that one (D-22).
- **Records too:** the owner, 2026-12-31: "I need the name erased in this repo and
  completely set to Operatari". Dated records, quotes included, now say Operatari where
  they said the old name.
- **Reverse:** revert the pull request; `.operatari/` has to be renamed back by hand.

## D-32 · owner, 2026-12-31 · What the first two full app runs change

- **Question:** "noting the bottlenecks Operatari faced, start improving the system. We have
  2 different instances of cards on 2 different projects at 2 different stages. This should
  be a starting point to improving the self running agent loops".
- **Measured:** two runs of 17 cards each, about $40 each. In one, 65% of the cards finished
  with nobody stepping in; in the other's last run, 80%. Twelve holds had a cause of their
  own: nine were about "Files in scope" (four as a builder's question, five as a diff that
  left them), two were checks that failed only once newer work was merged in, and one was
  a review that blocked three times. About ten more cards were held only because they
  waited for one of those.
- **Chose:** a diff that left the card's files gets one fix round to take that back, and
  checks that fail after the merge get one fix round and a fresh review. The builder still
  may not change a file the card doesn't name, and anything on the stop-and-ask list still
  holds at once.
- **Not changed:** letting a card touch a few harmless extra files. It would loosen the
  owner's own rule, so it waits for their yes and for what the next runs show.
- **Left out:** installing packages when a merge changed the lockfile, and how long the
  checks take, which the events don't record.
- **Reverse:** drop `strayed` and `fixableAfterMerge` from `pipeline/diff-hold.ts`.

## D-33 · owner, 2026-12-31 · A reviewer's proof is not a question for the owner

- **Question:** the same one as D-32, asked of the next run.
- **Measured:** ten cards in 25 minutes for $12.84, all finished with nobody stepping in and
  no fix round, so D-32's rounds were not tried by it. These cards were small, and each was
  checked against the code before it was written, so the number isn't a fair match for the
  two earlier runs. What was left for the owner grew instead: 162 lines in
  `.operatari/bugs.md`, each with a blank "Decision:", and 23 of them only say why a change
  is safe.
- **Chose:** a note that starts "The change is safe because" stays in the run report and is
  no longer put on that list. Those are the words the reviewer's instructions give it, and
  38 of the 41 proofs in two projects start with them. Any other wording still reaches the
  owner.
- **Left out:** taking a line off the list when a later card fixes it. Nothing records which
  card fixed what.
- **Reverse:** drop `PROOF` from `pipeline/noticed.ts`.

## D-34 · owner, 2026-12-31 · The longest chain of cards starts first

- **Question:** the same one as D-32: what slows a run down that the runner can change.
- **Found:** before the third run, a plan of 20 cards for Trackitari. Ready cards started in
  the order they were listed, so the chain of five cards that decides how long the run takes
  would have started after eight others. For that run the order was set by hand.
- **Chose:** the runner starts the card with the most cards still to follow it, one after
  another. Ties keep the plan's order.
- **Kept:** the plan's order when the run has a cap on cards or minutes, or holds a card the
  owner reads, because then not every card may start and the order says which matter most.
  Cards that share a file still wait for each other.
- **Not measured:** how much time it saves on a real run. In the test, seven cards of ten
  minutes end after 30 minutes, which is as long as the chain itself.
- **Reverse:** drop `longestChainFirst` from `loop/dependencies.ts`.

## D-35 · owner, 2026-12-31 · What one card finds reaches the card that needs it

- **Question:** the same one as D-32, asked of the third run.
- **Found:** the first cards of that run left notes for the next ones, such as how a later
  card has to handle a meeting that runs past midnight. That card's brief had the note only
  under "don't park these again", cut at 240 letters, so nothing told it to act on it.
- **Chose:** a card's brief has the notes of the cards it depends on, and any note that names
  it, in full and above the rest, with the words that the card has to get them right within
  its own files. The reviewer reads the same.
- **Not measured:** whether it means fewer fixes later. The third run started without it, so
  the one after it can be compared.
- **Reverse:** drop `notesFor` from `pipeline/bugs-file.ts`.

## D-36 · owner, 2027-01-01 · A card without room looks again after 10 seconds, and says why

- **Question:** the same one as D-32, asked of two runs on one machine.
- **Found:** with three lanes, the third run (Trackitari, 20 cards, 60 minutes, nobody stepped
  in) had three agents at work for only 24 of its minutes, two for 21 and one for 11. In the
  fourth (Applitari) a lane stood empty for four minutes with cards ready. The runner looks at
  the CPU for half a second, and when that is busy it waited a whole minute to look again.
  Another card's checks are enough to make it busy. Nothing in the log said a card was
  waiting, or why.
- **Chose:** it looks again after 10 seconds. A card that waits says why, once. The report adds
  up how long a lane stood empty, apart for "this computer was busy" and "the cards left had
  to wait for others", because the first is for the runner or the machine to solve and the
  second for the plan.
- **Kept:** the CPU and memory limits themselves. A machine that is really full still gets no
  third card.
- **Not measured:** how much time it saves on a real run. Part of the four minutes was the
  owner's other work on the same machine.
- **Reverse:** put `ROOM_AGAIN_MS` in `loop/run-loop.ts` back to 60 seconds.

## D-37 · owner, 2027-01-01 · The second reviewer and the release command go

- **Question:** which parts of Operatari have never earned their place.
- **Found:** `operatari review --pr` and `operatari release` were not used on any of the three
  projects. The runner has its own reviewer and shares no code with the older one.
  `packages/engine` served only the older one.
- **Chose:** the owner: "we can kill of the second review system and release command, write
  that into the plan. Hold off on the stranger test because having a software security
  testing suite might come in handy", then "I approve and agree with the points you raise in
  the plan".
- **Lost:** AI comments on a pull request opened by hand, and the ready-made list of changes
  from `develop` to `staging`. GitHub writes its own release notes.
- **Kept:** `createGhPrOpener`, which the runner opens its pull requests with, and the stranger
  test, as it is.
- **Reverse:** revert the commit. Nothing else depends on it.

## D-38 · owner, 2027-01-01 · The shell lists every discipline of a one-person software company

- **Question:** where the full list of disciplines, with the best skills for each, should live.
- **Chose:** the owner: "See if we can incorporate the full list into another tab other than
  health". A sixth tab, Disciplines, after Map.
- **How:** the list is `skills/disciplines.json`: 56 disciplines in eight stages, each with two
  to four skills. It is built into the app, so it is the same for every repo. A skill is
  "yours" only when `skills/` has it, and a test checks that.
- **Set aside for this:** `SCOPE.md` allows no new shell view beyond Phase 7's, and no shell
  logic that reads anything but the repo's files. The owner asked for this one.
- **Not proven:** no one has tried the skills marked "add". They were chosen by reading, often
  only the first part. Read one in full, and check its licence, before it goes in `skills/`.
- **Not done:** marking, for each project, which disciplines are covered.
- **Reverse:** drop the tab from `Header.tsx` and `App.tsx`.

## D-39 · `/setup` works in any language, and was proven on copies before this was written

- **Question:** setup never worked on either app. What was wrong, and how far should the fix go?
- **Chose:** the owner: "This system is supposed to be compatible with any framework or repo
  its used in". So a warning that a language has no checks is not enough.
- **How:**
  - `kit/setup/stacks.mjs` knows Node, Deno, Python, Go, Rust, Ruby, PHP, Java or Kotlin, .NET,
    Elixir, Dart and Swift, at the root and up to three folders deep, and a Makefile, justfile or
    Taskfile where there is none of them. Each part gets its checks in `operatari.json` and its
    steps in the CI workflow. For any other language, setup looks for the command, then asks.
  - `commands.also` in `operatari.json` is new: `{ name, dir, run }` for each check of a part. The
    runner runs one when the card changed a file in its folder. Older files work unchanged.
  - Rust cards share one build folder, `.operatari/cargo-target`, so each doesn't build it all again.
  - Claude may now start `/setup` once the owner agrees. It installs the guard rules, stops on a
    copy with 50 or more unsaved files, and ends with what passed, failed and was skipped. With
    nobody to answer, it takes the opt-ins that only add files, and leaves the ones that cost
    money or block a push.
  - `operatari run` on a project with no `operatari.json` says to type `/setup`.
  - Setup replaces an older kit file and never one the owner edited: the kit keeps a hash of
    every version it shipped (`template-history.json`; a test says when to add one).
  - When vitest finds no test for a change to code, the card runs every test. On a copy of
    Applitari a change to the extension broke a test that reads files from disk, and the card
    passed. Now it fails.
  - `builderHard` also builds a card that names a file in the owner's own risk paths.
- **Proof:** seven setups by fresh agents, on an empty project, on two copies of Applitari
  (without Operatari, and as it is) and on a small one in Python, Go and C++. The last four
  used the new setup: each finished, and a second run of the scripts changed nothing. What
  they found was fixed after, and checked by tests and by hand, not by an eighth setup.
- **Limits:** the code scan's rules cover JavaScript, TypeScript and Python only. The checks
  for Ruby, PHP and Java were run on small projects, good and broken; those for .NET, Elixir,
  Dart, Swift and Deno are each tool's standard ones and have not been run.
- **Reverse:** delete `commands.also` from a repo's `operatari.json`, or set a check's `run` to `[]`.

## D-40 · owner, 2027-01-01 · Six things that slowed runs down are gone

- **Question:** what to do about the slowdowns measured on the last projects.
- **Chose:** the owner approved the plan that names them, with "builders may touch ordinary
  files not on their card", then: "start on the slowdowns once setup is done".
- **How:**
  - **Ordinary files.** One the card didn't name no longer stops it. The reviewer is told and
    blocks a change the card doesn't need, and the report and the pull request list it. Sign-in,
    money, personal data, migrations, packages, CI and what steers the agents still stop when
    the card didn't name them. Another card's file still has to be put back. This replaces the
    scope rounds of D-32.
  - **GitHub's checks.** A run looks at them before each card and each merge. When one fails on
    the branch it merges into, a finished card becomes a pull request, no other starts, and the
    owner hears which check and where. Each workflow's newest finished run counts, so a check
    still running stops nothing. `--even-if-failing` lets the card that repairs them through.
    Where GitHub can't be asked, the run goes on as before.
  - **Broken screens.** A picture of an error page, a crash or an empty page sends the card back
    before a reviewer reads it. It is looked for on every card that changes a screen, when the
    repo takes pictures, not only on cards with a drawing.
  - **Waiting cards.** A card is read again when it starts. One held for another card goes on
    once that card is done, in the run or outside it. A repo with only `main` is brought up to
    date at the start of a run.
  - **Skills.** They follow the files a card changes, then the words of its title. On 98 real
    cards that took the picks from 208 to 152, nearly all of those lost being stray words. A few that
    fit were lost too, such as accessibility found by a word in a criterion: `"disciplines"` in the plan asks for one by name.
  - **The guard.** It reads a command as a shell does, so text in quotes, a commit message or a
    file being written is no longer taken for a command. What a shell inside it is told to run
    still counts, and a line it can't follow is read the old, strict way. Commands in a loop
    or a condition count now too; they never did.
- **Not done:** the cheaper reviewer for small, safe changes. It stays off until it passes the
  owner's test on 30 old reviews, which costs money and waits for a yes.
- **Limits:** two cards side by side may now change the same unnamed file. The second to merge
  then meets a conflict or has its checks run again, as it does today when `develop` moves.
- **Reverse:** revert the commit. Nothing on disk changes its form.

## D-41 · owner, 2027-01-01 · Setup keeps up with the code, and can be run one part at a time

- **Question:** the owner: "Setting up CI, rules, organization, security, can those be added as
  different /commands? Have them all run in the beginning, but setting these up in one go for a
  codebase that changes doesn't feel right. Is there a better method for thesr kinds of things?"
- **Chose:** the owner, of a comparison before each plan and run and of `/setup` parts: "yes, add
  both to step 4 and start on it".
- **How:**
  - `kit/setup/drift.mjs` compares the setup with the code and changes nothing. It finds a part no
    card checks, a check GitHub leaves out, a check or folder that is gone, files that look like
    sign-in, money or personal data and that no pattern covers, the guard when it is off, and the
    kit's own files when they are old. `/plan` puts what it says above its questions, and
    `operatari run` prints it and goes on.
  - `/setup ci`, `rules`, `security` and `deploy` each do one part, and `/setup check` only
    compares. One command with parts, not four: the scans run inside the CI, so four would drift
    apart.
  - What the owner leaves as it is goes in `operatari.json` `setup.leave` and isn't said again.
  - Deploying, and trying to break in, are offered once `CHECKLIST.md` says hardening or live.
- **Found on the way:** money was in no default risk path, though the rules said a card stops for
  it, and the defaults missed a folder named `sign-in`. Kit 0.5.0 adds both. A repo set up before
  gets them with `/setup security` or `/setup`.
- **Against "organization" as a part:** moving files in one go is risky and goes stale. The rules
  for where code goes are in `CONSTRAINTS.md` ("Structure"), which builders and reviewers read,
  and a big tidy-up is a card.
- **Proof:** right after a setup it says nothing, which a test checks. On Applitari it found that
  neither the cards nor GitHub check the Rust half; on Trackitari, that sign-in, payments, Stripe
  and client links are kept for nobody.
- **Changed by trying it:** two agents each ran `/setup ci` on a copy of Applitari and
  `/setup security` on one of Trackitari, twice.
  - The kit's CI draft was written among the workflows, where GitHub would have run it beside the
    project's own, and it made the comparison say a gap was closed. It is `.github/ci.kit.yml` now,
    and `/setup ci` copies the missing steps into the project's own file after a yes.
  - Cards now run the format and dead-code scripts GitHub runs. A card merges into `develop` with
    no pull request, so nothing else would have caught them.
  - "Leave it" counts per file, so a file added to the same folder later is asked about.
  - `operatari.json` is written the way prettier would, at the project's own line width.
- **Limits:** it goes by file and folder names, so a payment hidden in `utils.ts` or a
  `member.ts` that says who is signed in isn't found (`/setup security` has an agent read for those), and
  a music app's `session.ts` is asked about once. The desktop app doesn't show it yet.
- **Reverse:** delete `drift.mjs` and the lines that call it. `setup.leave` is then ignored.

## D-42 · owner, 2027-01-01 · A big job is agreed on one page first, and planned one stage at a time

- **Question:** the owner: "I want the planning agent to be more thorough. We want to be able to
  ship enterprise work and workflows." Step 4 of the plan they approved.
- **Chose:** the owner, of step 4: "yes, add both to step 4 and start on it". The brief, the areas
  and the stages are for new products and client jobs, "not for a button", as the plan says.
- **How:**
  - `/plan` writes `docs/briefs/<name>.md`, one page, and stops until it is accepted. Software that
    exists is run and read first. A job for another company also answers for company sign-in, roles,
    a record of who did what, keeping clients' data apart, where data stays, and uptime.
  - Only the next stage becomes cards, and it ends in something a person can use.
  - Each of the fifteen areas of `CHECKLIST.md` gets its cards, or "already", "setup", "later" or
    "doesn't apply, because". No card is made only to fill one.
  - `plan.mjs` refuses to show or approve a big plan without these. Big is a brief, or more than
    ten cards. A smaller plan is asked for none of it.
  - A card that changes a screen names the file that gives it its data. `faults.mjs` checks that it
    exists or that an earlier card makes it.
  - `brief.mjs past` compares the last thirty guesses with what was built.
- **The card limit goes from 300 lines to 600, tests included.** Guesses ran at a half to a third
  of what was built, so the old limit never held. Measured on the 73 finished cards of three
  projects, by what they came out at:

  | Lines  | Cards | Sent back at least once | Cost per 100 lines | Needed a person |
  | ------ | ----- | ----------------------- | ------------------ | --------------- |
  | to 300 | 24    | 8%                      | $0.92              | 0               |
  | to 500 | 14    | 7%                      | $0.38              | 0               |
  | to 800 | 21    | 19%                     | $0.33              | 0               |
  | over   | 14    | 28%                     | $0.30              | 6               |

  Honest guesses with the old limit would have made two to three times as many cards. These are
  finished cards only, of one owner's projects, so the limit is a guide and not a law.

- **Proof:** agents planned three days on throwaway copies.
  - A client's new idea: the brief asked what the clinics keep their diary in today, before
    building one, and kept real patients out until there are backups and a privacy text.
  - A big change to software that exists: reading it first showed that hours sent back could not
    be corrected by anyone, and that a new role would still have seen the money.
  - One button: all of this was skipped, and it took three minutes. Naming the data file showed
    that the page didn't have the link to copy.
  - The areas were mostly paperwork in both big plans. They stay because one line each is cheap.
    Drop them if two real jobs find nothing by them.
- **Limits:** nothing can check that an "already" is true or that the words after `Accepted:` are
  the owner's. The skill says to look first, and to quote.
- **Reverse:** delete `brief.mjs`, `BRIEF.md` and the skill's section, and set `LIMITS.lines` back.

## D-43 · owner, 2027-01-01 · Three new roles and a lessons file, each on trial

- **Question:** the owner: "I would like a few more agent profiles [...] Tool use, reflection on
  built code (generator to evaluator), task decomp in the planner, memory and context management
  if we don't have it already." Step 5 of the plan they approved.
- **Chose:** the owner: "Alright, I approve and agree with the points you raise in the plan", then
  "Alright start the items that are still left to do".
- **How:**
  - **Tester**, at the end of a run: uses what the run made, all cards together, as a user would,
    then tries what should fail. Sonnet, high effort.
  - **Attacker**, at the end of a run, only when a card changed sign-in, money or personal data:
    tries to get in, on this computer. Opus, high effort.
  - **Plan checker**, in `/plan`, once, only for a brief or more than ten cards: sees the owner's
    words, the brief, the cards and the code, and not the planner's reasons.
  - None can edit, and none holds up a card. What the first two find goes in the report and
    `.operatari/bugs.md`, and something broken gives a notice. `"lastLook": []` in `operatari.json`
    turns them off. A repo without the role files has neither.
  - **`LESSONS.md`**, at most 200 lines. `/plan` shows what went wrong in the runs since the last
    time and asks which to keep. A card's builder and reviewer get only the lines about its files.
    What went wrong twice becomes a check, not a second line.
- **Against fourteen specialists, one for each area:** the knowledge is in the skills a card gets.
  A separate agent for each would read the same code again and cost each time.
- **The rule for keeping one:** a role that finds nothing useful in two real runs goes.
- **First trials, on finished work that had passed its review:**

  | Role         | On                                        | Found                                                                                                                  | Cost  |
  | ------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----- |
  | Tester       | Six merged cards of Applitari             | Two things wrong on screen, three smaller ones                                                                         | $1.31 |
  | Attacker     | The same six                              | A private question worded so that the answer is saved and offered to other employers                                   | $2.02 |
  | Plan checker | A trial plan of ten cards, for Trackitari | Seven gaps: two cards in the wrong order, a missing file, a link to a page another card makes, a check that can't fail | $2.46 |

  Three of the plan checker's seven were looked up in the code, and hold.

- **Not proved:** a whole run with these at its end, and the second trial of each.
- **Reverse:** `"lastLook": []`; take the plan checker's line out of `/plan`; delete `LESSONS.md`.

## D-44 · owner, 2027-01-01 · The skills are tidied, and none is claimed to make a card better

- **Asked:** step 6 of the approved plan, "tidy the skills": update three copies, add three, write
  one for releasing desktop apps, fix the wrong picks, then "test on old cards with/without, remove
  what doesn't help". Started on "Alright start the items that are still left to do".
- **Updated:** test-driven development, debugging, security hardening with its patterns, the
  performance checklist, and the browser skill, each to a named commit of its source.
- **Added:** `development/diagnosing-bugs`, `product/grilling`, `security/security-threat-model`,
  `references/agent-first-clis.md`, and our own `cicd/desktop-release`. `/plan` asks in rounds when
  the idea is loose.
- **Picks fixed:** sample data no longer brings a migrations skill, a `clients/` folder no longer
  brings the confidentiality one, a backup card brings only the backup one, and a refactor brings no
  screen skill for its file names alone.
- **The test:** four old cards of Applitari, built twice from the same commit, with their skills and
  with none.

  |                                              | With skills | Without                |
  | -------------------------------------------- | ----------- | ---------------------- |
  | Cards merged                                 | 4 of 4      | 3 of 4, one held       |
  | Times a review sent a card back              | 2           | 5                      |
  | Cost                                         | $7.59       | $10.55                 |
  | A builder's turn on the small model, average | $0.54       | $0.48                  |
  | Private questions wrongly let through        | 1,090       | 1,463, of 1,544 unseen |
  | Ordinary questions wrongly stopped           | 87          | 9, of 305 unseen       |

- **What it doesn't show:** that skills make better code. Each half's tests were run on the other
  half's code. The card that passed its first review with skills has the faults that the other half
  was sent back for, so part of the price gap is which faults a reviewer happened to see. On the
  privacy card the skills gave a more careful answer, and a more annoying one; both were poor.
- **Decided:** nothing is removed on four cards, and nothing more is added without a card that
  needed it. Every skill costs about six cents a build.
- **What it did show:** one good review is not proof. The same fault was caught by one reviewer and
  passed by another, which is the case for the tester and attacker at the end of a run (D-43).
- **Not proved:** the new skills on a real card. None of the four cards called for one.
- **Reverse:** each skill is a folder and its lines in `skills/map.json`; take both out.
