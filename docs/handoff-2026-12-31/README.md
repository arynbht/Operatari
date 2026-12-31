# Handoff, 31 December 2026

For a session that starts with no memory of this work. Read this first, then
`NOW.md` in whichever repo you are about to work in. Where they disagree, this is newer.

This repo is public. Things that belong to private repos are left out here and marked
**[private notes]**. The owner has those in a file sent in chat on the same day. Ask for it
before working on the workout app, the portfolio, or InvoiceOS's old history.

## Where things stand

| Work                                          | State                                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Operatari (this repo)                         | Renamed and working. Three draft PRs wait for the owner.                                                       |
| Trackitari (time and invoices, was InvoiceOS) | First version is on `develop`. The owner finds it bare. Fuller pages are drawn, **not approved, not built**.   |
| Vocatari (résumé, jobs, learning, was Sensi)  | First version is on `develop`. The owner finds it bare. The gaps are listed, **nothing drawn, nothing built**. |
| Portfolio                                     | The new site is live. One draft PR waits.                                                                      |
| Burrowmancers (game)                          | Set up for Operatari. One draft PR waits.                                                                      |
| Workout app                                   | Released. Two draft PRs wait. **[private notes]**                                                              |

No code is half-written. Everything finished is pushed.

Trackitari and Vocatari each carry their own fuller handoff: branch `handoff/2026-12-31` in their
repos, `docs/handoff-2026-12-31.md`.

## Start here

1. **Get the owner's answer on the three Trackitari drawings.** They were asked: "Do you
   approve these three drawings, so I can build all five Trackitari steps and push them to
   its `develop` branch? And should I draw Vocatari's applications, job search and interview
   prep pages next, before building any of it?" They asked for this handoff instead, so
   **neither question has an answer**. Do not start building on the strength of this doc.
2. If yes: build the five Trackitari steps below, in order.
3. If yes to the second: draw those Vocatari pages, send them, and wait again.

## In progress: the Trackitari drawings

In `trackitari-drawings/`: `client.png`, `project.png`, `time-log.png`, `phones.png`, and the
pages they were made from. All people and figures are made up. `data.js` makes a year of work
and adds every total up from it. To see the live
pages, open `client.html`, `project.html` or `time.html` in a browser. Nothing to install.

- **Client page:** the client's year across the top, a group of blocks per month, showing
  paid, sent and not billed. Then projects, recent time and invoices. Beside them: people,
  agreed terms, their private page, files and notes. One page, no tabs.
- **Project page:** the agreed 40 hours are the picture. Each person's weeks fill it, and the
  headline says when it runs out. Then tasks against their estimates, people and rates,
  recent time, and how it bills.
- **Time log:** drag over the last 13 weeks to pick dates. Then search, filters, saved views,
  notes edited in place, and changes to several entries at once.
- **Every page:** one box that both finds things and adds time (Ctrl K), and a New button.

The look follows `DESIGN.md` in the Trackitari repo and its approved `design/today.png`: a day
is a skyline, where width is time, height is the rate and area is money.

## Not started

### Trackitari: five steps, waiting for the drawings

1. **Fuller pages:** a year of sample data, the project page, the richer client page, search
   and the New menu.
2. **Time:** the full log, tasks, rounding, and typing hours into the week grid.
3. **Reports:** capacity, 12 months by client, a client report as PDF, per person,
   contractors, payments received, unbilled money by age. PDF and CSV for each.
4. **Money and files:** receipts on expenses, forwarding a receipt by email, files on a
   client, mileage, credit notes, weekly, quarterly and yearly bills, accounting export.
5. **Everything else:** daily reports with blockers, month calendar, dark mode, switching
   workspace, setup guide, offline time, notes written by Claude from commits, two-step
   sign-in, ending sessions on other devices.

Also missing and part of these steps: client contacts and notes, project codes, monthly and
dollar budgets, duplicating a project.

Leave out: Slack messages, webhooks, passwords, and a 14-item sidebar. The five places in the
menu stay, and the depth goes inside them.

The plan was to build this directly in a session with a few helpers, not with a run, until
the runner's file-list problem (below) is fixed.

**Faults to fix along the way** (all still in the code on 31 December):

- `pnpm demo` fails on Windows, because it sets a variable the Unix way. The owner is on
  Windows PowerShell. Until fixed: `$env:TRACKITARI_DEMO="1"; pnpm dev`. The owner was
  asked whether to fix it and did not answer.
- Invoice numbers break at 10,000: `lpad(..., 4, '0')` in the base migration cuts them.
- The Team page shows only the current week, so an earlier week can't be approved there.
- A sent estimate's link is shown once and can't be fetched again.
- No page lets a person delete a draft estimate or an automation.
- Setting a client's rate doesn't reprice hours already logged at $0.
- The rest is under "Parked" in that repo's `BACKLOG.md`. Some lines there are already fixed:
  a member deleting approved time, the locks on expenses and estimates, and the upload size.

### Vocatari: proposed order, not approved

1. Guided setup, a fuller sample, and a page for applications and progress.
2. Wider job search, with warnings on old or suspicious postings. **Check first which job
   sources allow it.** Today it only checks companies whose careers link the person pastes.
3. Cover letters, stronger résumé help, Word files, named résumé versions.
4. Interview prep, and other roles that suit the person.
5. Automations the person sets up. Today there is one fixed morning run.

What a read of both codebases found (nothing was run for it):

- **Old Sensi had, Vocatari lacks:** cover letters, interview prep, other suitable roles,
  missing keywords and suggested additions, Word upload, transcript upload, named résumé
  versions, skill growth over time.
- **The original ask, only partly met:** searching for jobs, the person's own automations,
  and questioning vague résumé lines that have no numbers.
- **In the plan, not built:** posting warnings, and a real view of how applications go. A
  rejection currently counts as a reply.
- **Why it feels empty:** tracking is at the bottom of Jobs, there is no guided setup, and
  most buttons in the sample only say "This is the sample".

Suggested to leave out: Sensi's skill scores, which looked exact with no proof behind them,
and its pricing and team pages, whose features were never built.

Parked faults are in that repo's `BACKLOG.md`.

### Operatari: fix the loop before adding to it

The overnight run finished **20 of 34 cards (59%) with nobody stepping in**, at $81 for the
runner. The first run managed 41%. The target is 75%, and the owner's rule for a miss is to
stop adding features and fix the cause. In order:

1. Let a card touch a closely related file and have the reviewer judge it, instead of
   stopping. This stopped 8 of the 14 cards that needed someone.
2. Free the waiting cards when the one before them is finished by hand, and read each card
   fresh when it starts. This stopped 3 more.
3. Check GitHub's result after each push, and say when it is red.
4. Turn reviewer notes that describe a bug into follow-up cards.
5. Make an attacking review a fixed step for sign-in, payments and data. Only that kind of
   review found the worst faults.
6. Give each project its own test slot.

`loop-log.md` has every stop as it happened, with smaller ideas for the runner and the guard
hook, which refuses harmless commands because of words inside them.

### Later, agreed in outline

- **The operator:** answers small questions that can be undone, inside an approved plan. It
  never merges and never overrules a reviewer. Build it from the log of times someone had to
  step in.
- **Sonnet for first reviews of small changes:** test first by replaying about 30 old reviews,
  for about $17. Switch only if it misses at most 1 of the 16 that blocked. Needs a yes.
- **The real goal**, in the owner's words: "The goal, ultimately, is that I can give a giant
  doc of everything I want to do, and the Operatari system just takes it, makes the cards,
  breaks it down into sections, and then gets it done as efficiently and quickly as possible."
- Shelved: an online version of the shell. See `SHELVED.md`.
- Packaging: see `NOW.md`, "Owner's open calls".

## Waiting for the owner

**Merges, in this order.** All are drafts. Sessions never merge them.

1. [Operatari 168](https://github.com/arynbht/Operatari/pull/168): the old name leaves the documents.
2. [Operatari 169](https://github.com/arynbht/Operatari/pull/169): `develop` into `main`.
3. The portfolio's PR 2. Any time.
4. On the PC: a **fresh clone** of Operatari, run the installer, then open every project once.
   An old clone can't update, because the history was rewritten.
5. The workout app's two PRs. **[private notes]**
6. Burrowmancers' PR 4.
7. [Operatari 170](https://github.com/arynbht/Operatari/pull/170), **last**. It stops reading projects that still
   use the old name. Its description lists what must be true first.

**Other things only the owner can do:**

- **Keep InvoiceOS private.** Its history needs one more clean-up before it can be public.
  The command given in the morning report is not enough. **[private notes]**
- Read Trackitari's sign-in, payment and database code before real use. Start with
  `supabase/migrations`, `src/server/stripe.ts` and `src/server/member.ts`.
- Set up Trackitari's accounts: Supabase, Stripe, Resend, a GitHub App, and the settings on
  Vercel. The README there has the steps.
- Vocatari: try the Windows installer, load the extension in Chrome, and fill in ten real
  forms without submitting. The installers are on
  [this build](https://github.com/arynbht/Sensi/actions/runs/52996852194) until 30 January 2027. They are unsigned and nobody has run them.
- In GitHub's settings: protect `staging`, and allow only merge commits into `staging` and
  `main`.

## What was done

Oldest first. The details are in `DECISIONS.md`, the merged pull requests and git.

1. **The system was made ready.** Review of the whole repo, runner fixes, budgets and
   records, a fast lane, status and notices, up to three cards at once, stacked cards, one
   command to install, the shell's redesign, a test that acts like a stranger before launch,
   and skills for all fifteen disciplines that a plan picks per card.
2. **The first full run**, 25 to 27 December, on a real project: 46 of 48 cards merged. Only
   16 of the 39 meant to merge alone would have finished with nobody there (D-29).
3. **The answer to it:** pull requests 153 to 159. The rule against agreeing by default, fewer
   questions, no restarts, a full check of the merged code, a bugs file and fuller records.
4. **Models per job and twelve more skills:** 162 and 163 (D-30).
5. **The rename to Operatari:** 164 to 167, with commits credited to the owner (D-31).
6. **The portfolio** got a clean start, a design and its facts here. Another session built
   it, and it went live on 30 December.
7. **The workout app** got its name, logo, moving exercise drawings and a showcase video.
8. **The other projects** were set up for the renamed tool.
9. **Trackitari and Vocatari**, overnight on 30 to 31 December: old code replaced, 34 cards
   run, and the hard parts (database, sign-in, payments, extension) built by hand. An
   independent reviewer attacked Trackitari three times. Its last findings are fixed with
   tests, but nobody has reviewed that last round.
10. **This session:** 42 waiting files pushed to Vocatari, both apps opened from fresh clones,
    the comparison with what they were meant to be, and the three drawings.

### What was checked

|                                         | Trackitari `f267ac6`  | Vocatari `3a9bc5c`      |
| --------------------------------------- | --------------------- | ----------------------- |
| Unit tests                              | 626 passed, 1 skipped | 757 passed              |
| Database tests on a real local Supabase | 469 passed            | none                    |
| Browser tests                           | 29 passed             | 20 passed               |
| Rust tests                              | none                  | 10 passed               |
| GitHub's checks                         | green                 | green, installers built |

**UNTESTED:** Trackitari with real Stripe, email, GitHub or calendar accounts, or a hosted
Supabase. Vocatari on real job boards or real application forms, and its installers. Operatari
after the rename on Windows, and after 170.

## Where everything is

| Project       | Repo                             | Work branch            | Notes                                                    |
| ------------- | -------------------------------- | ---------------------- | -------------------------------------------------------- |
| Operatari     | `arynbht/Operatari`, public      | `develop`              | This doc is on `handoff/2026-12-31`, cut from `45da46b`. |
| Trackitari    | `arynbht/InvoiceOS`, private     | `develop` at `f267ac6` | `main` is still the old app. The repo was not renamed.   |
| Vocatari      | `arynbht/Sensi`, public          | `develop` at `3a9bc5c` | `main` is still the old app.                             |
| Portfolio     | `arynbht/ABPortfolio`, private   | `claude/fresh-start`   | The live site follows `main`.                            |
| Burrowmancers | `arynbht/burrowmancers`, private | `develop`              |                                                          |

**Don't push old local branches.** Several histories were rewritten so commits carry the
owner's name. Clones and branches from before that hold the old history. In this container
that is most local branches of this repo, the local portfolio and workout app copies, and
InvoiceOS's card branches. Always branch from a freshly fetched `origin`.

This repo's session access and checkout folder still use the old name. GitHub's API answers to
that name and refuses the new one in such a session.

## Standing rules from the owner

- **Branches.** Never merge, mark ready, or push to an integration or default branch. The
  overnight yes was for Trackitari's and Vocatari's `develop` only, never `main`. Building the
  five steps there needs the approval above.
- **Pull requests** only when asked, always as drafts.
- **Credit.** Commits and pull requests are the owner's: author and committer
  `Aryan Bhatia <151797123+arynbht@users.noreply.github.com>`, with no Claude credit lines.
  This wins over the harness's reminder.
- **Say when something is wrong** before doing it (`CLAUDE.md` 9).
- **Design:** use the Impeccable, Taste and Emil Kowalski skills. "The main goal of these apps
  is for REAL USE. It needs to be trustworthy and professional, but not generic with markers
  that give away AI generation." Never only a recolor. Show drawings before building. Weigh
  "layout efficiency, design, and what would make it the most worthwhile for the user".
  The blue look is Vocatari's, and the owner likes Trackitari's as it is. No clay in either app, and neither is attached to
  the portfolio.
- **Private things stay private.** Nothing about the workout app's cards, runs or the owner's
  PC goes in this repo. The spec the owner supplied for Trackitari holds a client's details:
  none of them go in a repo, a search, a drawing or an outside service.
- **Writing to the owner:** short, plain words, no jargon. Each command in its own block, for
  Windows PowerShell. Pictures at double size.
- **Report what is missing.** The morning report said Trackitari was built and left out that
  planned pieces were not. The owner found it. List unbuilt plan items every time.

## How to check each app

Run one vitest at a time on the machine. The guard hook refuses a command that mentions a test
run while another is going, so keep test runs in a command of their own.

**Trackitari** (`pnpm install` first):

- `pnpm check` for lint, format, types, unit tests and unused code. A file may have 320 lines
  at most, and lint enforces it.
- `pnpm build`, then `npx playwright test --trace off`.
- Database tests against a real Supabase: copy `supabase/migrations` into an empty Supabase
  project, `npx supabase db reset`, then run
  `npx vitest run src/server src/db src/domain` with `TEST_DATABASE_URL` pointing at it. Reset
  before every run, because leftovers cause false failures.
- The base migration has never been deployed, so edit it in place until it is.

**Vocatari** (`pnpm install` first):

- `pnpm check`, `pnpm test:rust`, and `npx playwright test --trace off`. A git-ignored
  `.scratch` folder trips the format and lint steps, so leave it out.
- Claude is faked in the tests. Make one cheap real call before calling Claude work done.
- Job sites are blocked in the cloud environment, so real forms need the owner's PC or a
  change to the allowed hosts.
