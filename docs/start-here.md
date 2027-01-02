# Start here

From nothing to a finished run on your own project. About 20 minutes the first time, most
of it waiting.

## 1. Once per machine

You need Node 22 or newer, pnpm, git, the `claude` command signed in, and the `gh` command
signed in (for cards that end as pull requests). In your Operatari checkout:

```sh
node install.mjs
```

It says what it is doing, and stops with what to do if something is missing. `operatari --help` should then answer in any folder.

- **With the desktop app**: `node install.mjs --shell`. It downloads Electron too, and
  takes about 600 MB more on disk.
- **To update**: `node install.mjs --update`. It gets the newest version of the branch you
  are on and installs it again. If the checkout has changes of its own it stops and leaves
  them alone.

## 2. Once per project

In the project, start `claude` and type `/setup`. It writes the kit on a branch,
`chore/kit-setup`, commits it and pushes nothing. Read three things in its report:

- **The `check` lines**: the commands every card has to pass. They must pass today. A
  check that already fails holds every card.
- **The branch flow**: cards merge into `develop`, or, with trunk, open pull requests into
  `main`.
- **`riskPaths`** in `operatari.json`: a card that touches one never merges without you.
  Sign-in and payment folders are in by their usual names. Add your own.

Merge that branch into `develop`, and push `develop`.

A project changes after that. `/plan` and `operatari run` compare its setup with its code and
say what no longer fits, such as a new language that nothing checks or a payments file
nothing keeps for you. They change nothing. To catch up, type the part they name:

| Type              | It catches up                                               |
| ----------------- | ----------------------------------------------------------- |
| `/setup ci`       | What a card has to pass, and what GitHub checks             |
| `/setup security` | The files that always need you, the scans, the branch rules |
| `/setup rules`    | The guard, the agents' instructions, where code goes        |
| `/setup deploy`   | Deploying, once the project gets there                      |
| `/setup check`    | Nothing: it only says what no longer fits                   |

Say what should stay as it is, and you aren't asked about it again.

## 3. Each day

1. Copy `days/DAY.md` (or start a file `days/<date>.md`) and say what you want: Must,
   Should, Could, and what done means.
2. In `claude`: `/plan days/<date>.md`. It answers with a page of cards and its questions.
   Reply `go`, or `go except T-3; T-2: <your answer>`. It commits the cards.
   When it shows looks for new screens, pick one in the same reply: `go except look: 2`.
   Each card on that page says which skills it gets: security ones for sign-in, accessibility
   ones for the keyboard, and so on. They are picked from what the card touches and copied
   into the project when you approve. To change one, say so: `T-3: use security/x`.
   For a whole new design, say "redesign" and which screens. It draws three, and a card that
   comes back with only new colours is sent back to be rebuilt.

   For a new product, a client's job or a big change it first writes one page: who it is for,
   what they can do, what it won't do, and the stages. Change it until you agree, then say
   yes. Only then does it write cards, and only for the next stage. A small change skips this.

3. Start the run, either way:
   - the shell, on Now: **Start a run**, read the plan, **Start the run**;
   - a terminal in the project: `operatari run` shows the plan, `operatari run --go`
     starts it.
4. Leave it. Low-risk cards merge into `develop` after their checks and a review. One
   on a risk path (sign-in, personal data, CI, packages, migrations) is built and reviewed
   too, then opens a pull request for you. A card that adds a package, or changes how the
   agents work (`.claude/`, `CLAUDE.md`, `operatari.json`), is held: do it with Claude in a
   session. A card you approve that changes CI is pushed as a branch, and GitHub may run
   its new steps before you have read them. The run carries on through every approved card, so one long document is one run. It leaves
   cards for the next run only when the open pull requests reach your `reviewBudget`, and
   it stops when three cards in a row fail.
5. Come back to what needs you, on Now or with `operatari status`:
   - **a question**: answer it on Now, or after `Answer:` in `.operatari/questions.md`. A
     run that is still going carries on by itself: it stays open for the answer, and uses no
     agent while it waits. One that has ended needs **Resume the run**, or
     `operatari run --resume --go`;
   - **a pull request**: read it and merge it yourself, with any of GitHub's merge
     buttons. If it says to merge another one first, do that. Until then a new run
     leaves that card alone;
   - **a held card**: Now says why. If only the push or the pull request failed, fix that
     and resume: nothing is built twice.
   - **what the agents noticed and left alone**: the run ends with that list. Write `fix`,
     `keep` or `drop` after each `Decision:` in `.operatari/bugs.md`, then run `/card bugs` in
     Claude Code. A crash or lost data doesn't wait for the end: you get a notice at once.
   - **what the tester found**: someone who didn't build it used what the run made, and says
     what is broken and how to see it. Mark it like the lines above.
6. While a run is going, from another terminal:
   - `operatari add T-0050` shows when a new approved card would start and what it would
     delay; `--go` adds it after the cards the run has, `--now --go` before the ones that
     wait. On a held card you have fixed, it tries that card again;
   - `operatari finish`, or **Stop the run** then **Finish, then stop**, ends the run once
     the cards it is on have finished. Resuming takes up the rest.
7. `operatari clean` lists the branches and folders that finished work left behind;
   `--go` deletes them.

For one small change without a plan: `operatari fast "fix the typo in the footer" --go`.

## For the first real day

- Pick two or three small cards, not a big one. Up to three run at once when their files
  don't overlap.
- To see everything before it lands, set `"deliver": "pr"` in `operatari.json`: every card
  opens a pull request. Take it out when you trust it.
- `"budget": { "cardUsd": 3 }` in `operatari.json` stops a card that costs more than that.
- `"agentMinutes": 45` in `operatari.json` gives each agent that long, instead of 30 minutes.
  One that runs out of time is followed by one that carries on from its work.

- To hear from a run on your phone, install the free ntfy app, subscribe to a long random name
  only you know, and set `"notify": { "url": "https://ntfy.sh/that-name" }` in
  `operatari.json`. Anyone who knows the name can read the notices. A run in the cloud can
  reach you no other way, and its network must allow `ntfy.sh`. The run warns you at the
  start when no notice gets through.
- Two settings catch what a card's own checks miss. `/setup` asks about both:
  - `"commands": { "full": ["npm", "run", "e2e"] }` runs the whole app's check on the merged
    code, every five merges and at the end. When it fails you are told at once, with the cards
    merged since it last passed; the run goes on.
  - `"commands": { "screenshots": [...] }` saves pictures of the screens. A card with a look
    to match then has them compared with the drawing you picked, before its review ends. A
    picture of an error page or an empty page sends any card back.
- A run stops when GitHub's checks fail on the branch your cards merge into, and tells you
  which one. Repair it, or run the card that does with `--even-if-failing`.

## Before you launch

`operatari stranger` acts like someone who found your app and wants in. It only ever runs
on an app of yours, on this machine or on your own staging address.

1. Make two ordinary test accounts, A and B, neither an admin. Have A save something.
2. In the project: `operatari stranger --init`. It writes `stranger.json` from what it finds
   in the project. Replace every `<...>`: which address holds A's thing, which order to
   try to pay for, which pages to walk. Delete the parts your app doesn't have.
3. Put the passwords in the environment, or in `.env.local`, under the names the file uses,
   such as `STRANGER_A_PASSWORD`. The file itself never holds one, so it can be committed.
4. `operatari stranger`. It starts the app if it isn't running, prints what happened and
   writes the whole list to `.operatari/stranger-report.md`, with each request to try again.

`operatari stranger --url http://localhost:3000` works without any file, and says what it
could not try.

| It says     | It means                                                                           |
| ----------- | ---------------------------------------------------------------------------------- |
| `broke in`  | It got through. Fix it before launch. The exit code is 1.                          |
| `held`      | It tried, and your app stopped it.                                                 |
| `unproven`  | The app answered, and what that means can't be told. It says what would settle it. |
| `not tried` | Nobody has looked, and why. Fill in more of `stranger.json`.                       |

- **On staging**, name the address yourself: `--url https://staging.example.com --i-own-this
staging.example.com`. Changes, fake payments and many tries in a row stay off there until
  you add `--allow-writes`, nor on localhost when the app's settings point at a
  database elsewhere. A Supabase database needs its own `--i-own-this`, and so does a
  Firebase project, by its id: `--i-own-this my-project`. The Realtime Database and Google's
  sign-in are at addresses of their own; the report names the one to add.
- **What it leaves behind**: A's record really is changed (use a test one), a test order may
  end up paid (make a new unpaid one each time), and A's sign-in may be locked for a few
  minutes after thirty wrong passwords or codes. With `signUp` filled in, up to ten new
  accounts stay behind. It never deletes anything.
- **What it costs**: with an `ai` address and no limit on it, up to thirty answers. Each
  address under `messages` can send up to ten real emails or texts, `askFirst` sends one,
  and each sign-up may send one too. They only go to the addresses you write in the file.
- **The keyboard part** uses the Chrome, Edge or Playwright browser already on the machine,
  and your project's own `axe-core` when it has one.
- It is a first look, not a full security test. The ids it prints are explained in
  `kit/setup/attacks.md`, which also lists what only a person can check.

## When something is in the way

| It says                                         | Do this                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `clean-checkout: … uncommitted change(s)`       | Commit or stash them. A run starts from a clean checkout.                 |
| `sets no command for the … check`               | Run `/setup` again, or add the command to `commands` in `operatari.json`. |
| `free RAM … is under …`                         | Close something, then resume.                                             |
| `run.json says a run is still going or crashed` | `operatari run --resume --go`, or **Resume the run**.                     |
| `review-budget: …`                              | Read and merge the open pull requests, then start a new run.              |
| `failing: 3 cards in a row failed`              | Read the last held card on Now, fix the cause, then resume.               |
| `usage limit`                                   | Wait for the limit to reset, then resume. The work is kept.               |
| `no role file for the …`                        | Run `/setup` again.                                                       |
