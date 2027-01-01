# Review and merge rules

Applies to every change. Claude Code loads this file at the start of each session.

## Before opening a pull request

1. Run the change with the `verify` skill and show the result: tests and build, and the app or a script for behavior changes. Do this right after implementing, before reporting the work as done. For a Web or mobile change, open the screen; unit tests alone do not count.
   - List what uses the code you changed, including screens you left unchanged, and check them under the condition the change is about, such as a rematch, a reconnect, or spectating. "Behavior unchanged" is not a check.
   - Add a test for that condition.
   - Record it in the table in the PR's Validation section. `.github/scripts/check-pr-validation.mjs` compares the table with the diff: a Claude Code hook runs it before `gh pr create`, and CI runs it on the PR. If something cannot be run, ask the user. Only write `未確認（利用者が了承: 理由）` after they agree.
2. Run `/code-review` on the branch. Do not use `/code-review ultra`; it is billed separately. For high-risk changes, also run `/security-review`.
3. Answer every finding: fix it, or give the reason it stays in the PR's Validation section.
4. Stop after three review rounds on one PR and reconsider the approach. From the second round, review only the new diff, and do not raise a finding that was already answered.

## What to check

- Identify a player by `seatId` or authenticated `userId`, never by `socketId`, which changes on every reconnect. This bug has come back several times.
- When a seat changes hands (human to COM, leave, removal, reconnect), update or remove every link from the old user to the seat together: the room player's `userId`, the session user, seat tokens, and the room membership.
- Keep Web and mobile behavior the same unless that makes one side's UX worse. When fixing a bug on one side, check the other first.
- A `contracts/` change has three consumers: backend, Web, and mobile. Check all three.
- A migration must work with the previous backend release, so the backend can be rolled back without rolling back the database.
- Game rules stay in the domain services. Gateways only authenticate, parse, manage Socket.IO room membership, call a use case, and emit events.
- Do not add Supabase traffic or logs the feature does not need: queries on timers or per turn, unbounded or `select('*')` reads, and per-turn log lines. Details: "Supabase traffic and logs" in the `review-meitra` skill.
- For a UI change, measure the hand cards, field cards, and their neighbors before and after, and report anything that got smaller. Details: "Element sizes" in the `review-meitra` skill.
- Report each finding with a file, a line, and a concrete failure. Skip style-only comments. If nothing is actionable, say so.

For a deeper review, use the `review-meitra` skill.

## Risk level

Set the level by what the change touches, not by who wrote it, and write it with the reason in the PR's Risk section.

| Level | The change touches | Before merging |
| :--- | :--- | :--- |
| High | `mei-tra-backend/supabase/migrations/`, auth or account deletion, reconnect, seat identity or COM replacement, `.github/workflows/`, `fly.toml`, EAS or app config | Run it locally and compare before and after. The user checks that evidence. |
| Medium | Game rule services, use cases, `contracts/`, shared Web or mobile state | `/code-review` and CI. The user reads the summary of the diff. |
| Low | Copy, styles, docs | CI passes. |

## Pull request size

Split independent changes into separate PRs, for example a server fix and a client navigation change, or a refactor and a feature.

## Risky new features

Ship them so the server can switch them off, for example with an environment variable the backend reads, because a mobile store build cannot be pulled back. Build the switch with the feature that needs it.

## Rolling back

How to roll back the backend, Web, mobile, and database: `docs/developer-guide/06-dev-ops-and-quality.md`, section 7.4. Fill in the PR's How to revert section with that in mind.

## Regressions

When a PR fixes a bug that an earlier PR introduced, add the `regression` label and `Caused by: #<number>` to its body. After changing these rules or the review approach, run `/code-review <number>` again on a few of the causing PRs (`gh pr list --label regression` lists the fixes) and check that the bug is now found.
