# Now

The present state of Rachetari, for whoever picks up next on any machine. Rewrite it;
don't append. History lives in git and `DECISIONS.md`. See `docs/pstack-lessons.md` §1.

Last written: 2026-12-27, cloud session, branch `claude/records-and-small-fixes`.

## Capsule

- The first full run on a real project is done: 46 of 48 cards merged, in 446 minutes with
  18 restarts. Only 16 of the 39 cards meant to merge by themselves would have finished
  with nobody there. D-29 records what that changed.
- The answer is 14 cards in five draft pull requests, one on top of the other. All are
  built and wait for the owner. Merge them in order: #154, #155, #156, #157, then the last.
- The last one was tried with real agents on a small made-up project, with all five
  together; its pull request says what that showed.
- UNTESTED: Windows for all five; CI on GitHub (it runs once a pull request is marked
  ready); the picture comparison inside a whole run; `/card bugs` with a real agent; a
  notice through a real ntfy topic.

## Threads

- [open PR #153] The installer says when an old `kit-skills` folder is in the way.
- [open PR #154] The no-bullshit rule: `CLAUDE.md` 9, and no plan without its pushback.
- [open PR #155] Fewer questions in a run. On #154.
- [open PR #156] No more restarts: answers and cards are taken while a run goes. On #155.
- [open PR #157] The full check on the merged code; screens against the drawing. On #156.
- [open PR, `claude/records-and-small-fixes`] The bugs file, fuller records, notices and
  pull requests from the cloud, two parked bugs. On #157.
- [planned, not started] The real test: the owner's next document, run with nobody there.

## Owner's open calls

- Merge the five, then run `node install.mjs` in the checkout and `/setup` in each project
  that should get the new role files.
- Which document is the real test? At least 75% of its cards should finish with no
  restart; the first run would have managed 41%. If it misses, look at why before adding
  anything.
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

## Next move

Merge #154 to the last in order. Then give `/plan` the next document, and start the run.
