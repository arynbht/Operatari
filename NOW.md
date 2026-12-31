# Now

The present state of Operatari, for whoever picks up next on any machine. Rewrite it;
don't append. History lives in git and `DECISIONS.md`. See `docs/pstack-lessons.md` §1.

Last written: 2026-12-30, cloud session, branch `claude/rename-operatari`.

**Newer than this page:** [`docs/handoff-2026-12-31/README.md`](docs/handoff-2026-12-31/README.md),
the handoff of 2026-12-31. Read it first. #160 is merged and the rename is done.

## Capsule

- The next real test is the owner's portfolio, started from an empty page so the effect can
  be measured from the first day. It is set up and pushed: `arynbht/abportfolio`, branch
  `claude/fresh-start`. Its `NOW.md` says how to start, its `docs/measure.md` what to record.
- The system is now called Operatari (D-31). Projects set up under the old name keep working.
- A practice card ran through #162 and #163 together with the portfolio's set-up: built, reviewed and
  merged in 2 minutes for $0.90 with nobody stepping in.
- UNTESTED: a run with the new skills on a card that needs them; the rename on Windows.

## Threads

- [open PR #160] `develop` into `main`. Last, with "Create a merge commit".
- [branch `claude/rename-operatari`] The rename. Rename the repo on GitHub before merging it:
  the install address uses the new name.
- [planned, waits for the portfolio's log] The operator: answers small questions that can be
  undone, inside the approved plan. Never merges, never overrules a reviewer.
- [planned, waits for a yes: about $17] Try first reviews of small changes on Sonnet, by
  replaying about 30 old reviews. Switch only if it misses at most 1 of 16 blocked ones.

## Owner's open calls

- Merge #160, rename the repo on GitHub, then merge the rename.
- At least 75% of the portfolio's cards should finish with no restart; the first run would
  have managed 41%. If it misses, look at why before adding anything.
- Packaging: Electron and Playwright out of the root install, a published `operatari`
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
- "yes, rename it to Operatari and update the video."

## Next move

In a new session on `arynbht/abportfolio`, branch `claude/fresh-start`: `/pickup`.
