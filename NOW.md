# Now

The present state of Rachetari, for whoever picks up next on any machine. Rewrite it;
don't append. History lives in git and `DECISIONS.md`. See `docs/pstack-lessons.md` §1.

Last written: 2026-12-29, cloud session, branch `claude/know-which-model`.

## Capsule

- The next real test is the owner's portfolio, started from an empty page so the effect can
  be measured from the first day. It is set up and pushed: `arynbht/abportfolio`, branch
  `claude/fresh-start`. Its `NOW.md` says how to start, its `docs/measure.md` what to record.
- Two draft pull requests wait for the owner, #162 and #163. They don't depend on each other.
  The portfolio needs both.
- A practice card ran through both together with the portfolio's set-up: built, reviewed and
  merged in 2 minutes for $0.90 with nobody stepping in.
- UNTESTED: a run with the new skills on a card that needs them; #162 on Windows.

## Threads

- [open PR #160] `develop` into `main`. Last, with "Create a merge commit".
- [open PR #161] A desktop test that sometimes failed on Windows.
- [open PR #162] Which model ran, live card steps, a log of each time someone steps in.
- [open PR #163] Twelve skills for the thin parts of the library.
- [planned, waits for the portfolio's log] The operator: answers small questions that can be
  undone, inside the approved plan. Never merges, never overrules a reviewer.
- [planned, waits for a yes: about $17] Try first reviews of small changes on Sonnet, by
  replaying about 30 old reviews. Switch only if it misses at most 1 of 16 blocked ones.

## Owner's open calls

- Merge #161, #162 and #163 into `develop`, then #160.
- At least 75% of the portfolio's cards should finish with no restart; the first run would
  have managed 41%. If it misses, look at why before adding anything.
- Packaging: Electron and Playwright out of the root install, a published `rachetari`
  command, one card store, the judge on `claude -p`.
- In GitHub settings: add `staging` to the ruleset that blocks deleting and force-pushing,
  and allow only merge commits into `staging` and `main`.

## Owner's rulings this session, word for word

- "add in a "no bullshit" clause that prevents you from blindly agreeing to something. If
  it isn't in the best interest of the project, inefficient, or downright wrong, I need
  claude to let me know so I can adjust the plan and we have good, clean cards to
  implement."
- "I approve these changes, and I agree with the recommendations in the 5 open questions."
- "Instead of creating a card on the spot to fix it right there and then, add it to a file
  so at the end of the session I can go through and see which ones to fix."
- "something to shelve: an online version of the shell that I can log into to see the
  progress you do on the cloud from here"
- "The goal, ultimately, is that I can give a giant doc of everything I want to do, and the
  Rachetari system just takes it, makes the cards, breaks it down into sections, and then
  gets it done as efficiently and quickly as possible."
- "The operator can answer reversible questions fir me."
- "we can measure from the start the impact this system has"

## Next move

In a new session on `arynbht/abportfolio`, branch `claude/fresh-start`: `/pickup`.
