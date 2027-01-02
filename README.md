# Operatari

Plan software as small cards, let agents build and review them, and get asked only what needs you.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/now-dark.png">
  <img alt="A run in progress: one card asks a question at the top, two are being built and reviewed, three wait and three have merged" src="docs/pictures/now-light.png">
</picture>

Ask an agent for a whole app and you get a big change nobody can read. Operatari cuts the work into
cards: what it's for, how to check it, and which files it may touch. You approve the cards once. Then it
builds them one after another, up to three at a time, and stops when it needs an answer.

- **Plan.** Write down what you want in plain words. `/plan` answers with a page of cards, its questions,
  and what it thinks is wrong with the idea. Nothing is built before you say go.
- **Build.** Each card gets its own copy of the code and its own agent, with only the files the card names.
- **Review.** The project's own checks run first. Then a second agent that didn't write the code reads the
  change, and has to show the line and the proof for anything it turns down.
- **Ask.** When a decision is yours, that card waits and the others carry on. You answer in a sentence and
  it picks up where it stopped.
- **Try it.** At the end another agent uses what was built, as a person would, and says what is broken.
- **Look after it.** Fifteen areas, from security to accessibility to backups, each with what passes, what
  fails and what nobody has checked yet.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/card-dark.png">
  <img alt="One card: its question, why it is needed, three criteria with the command that checks each, and the files it may touch" src="docs/pictures/card-light.png">
</picture>

Everything it knows is in plain files in your own repository: the cards, the decisions, the checklist. Close
the laptop, open another one, and carry on from there.

## What it won't do by itself

- **Touch `main`.** Finished cards go into `develop`. Releasing is yours.
- **Merge anything risky.** Sign-in, payments, personal data, packages, database changes and GitHub's own
  checks come to you as a pull request, or wait.
- **Call it done without proof.** A card names the command that checks each of its criteria, and the result
  is pasted beside it.
- **Hide the bill.** Each card shows what it cost, and you can set the most a card may spend.

It is a careful helper, not a guarantee. Read what matters before you release it.

## Install it

You need [Node](https://nodejs.org) 22 or newer, git, [pnpm](https://pnpm.io),
[Claude Code](https://claude.com/product/claude-code) signed in, and GitHub's
[`gh`](https://cli.github.com) for cards that end as pull requests.

```bash
git clone https://github.com/arynbht/Operatari.git
```

```bash
cd Operatari
```

```bash
node install.mjs --shell
```

That installs the `operatari` command, the commands for Claude Code and the desktop app. Leave off `--shell`
to do without the app. To open it:

```bash
pnpm --filter @arynbht/operatari-desktop preview
```

## Use it

In any project, new or old, open Claude Code and type `/setup`. It looks at what the project is made of,
adds what's missing on a branch of its own, and overwrites nothing. Then:

| You do this                          | And get                                            |
| ------------------------------------ | -------------------------------------------------- |
| `/plan days/monday.md`               | Your notes as a page of cards to approve           |
| `operatari run --go`                 | The approved cards built, reviewed and merged      |
| `operatari status`                   | Where each card is, and what it cost               |
| `operatari fast "fix the typo" --go` | One small change, without a plan                   |
| `operatari stranger`                 | An outsider's try at breaking into your app        |
| `/setup security`, `/setup ci`, …    | One part of the setup, caught up with today's code |

[docs/start-here.md](docs/start-here.md) goes from nothing to a finished run in about 20 minutes, and
[docs/manual.md](docs/manual.md) explains every command.

## How it is built

| Part              | What it does                                                                     |
| ----------------- | -------------------------------------------------------------------------------- |
| `packages/runner` | Builds, checks, reviews and delivers each card                                   |
| `packages/card`   | Reads a card, and refuses one that is missing something                          |
| `packages/cli`    | The `operatari` command                                                          |
| `apps/desktop`    | The desktop app: Electron and React                                              |
| `kit`             | `/setup` and what it puts in a project                                           |
| `skills`          | Know-how by area, such as testing or accessibility. Each card gets what it needs |
| `docs`, `cards`   | The guides, and the cards this repository was built from                         |

TypeScript all through. `pnpm check` runs types, lint, format, the rules on which part may use which, and
the tests. [DESIGN.md](DESIGN.md) says how the app should look and read, [DECISIONS.md](DECISIONS.md) what
was decided and why, and [SCOPE.md](SCOPE.md) what it is meant to be.

[Applitari](https://github.com/arynbht/Applitari), a desktop app for job searching, is built with it.

Made by [Aryan Bhatia](https://github.com/arynbht). [MIT licensed](LICENSE).
