# Task 3: `/review-pr` v2 on PR #23, the same PR as task 1

Curated session log. People are named by role.

| What          | Value                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Pull request  | [#23](https://github.com/Jasmine-G-uo/tablequeue/pull/23), head still `f73ef47`, still a draft           |
| Skill version | v2 ([`SKILL.md`](../../../.claude/skills/review-pr/SKILL.md)), from the `chore/28-review-pr-v2` worktree |
| How it ran    | Headless, `claude -p "/review-pr 23" …`, about ten minutes after task 1's review was posted              |
| Result        | 5 turns, 44 s, no refused calls. **No new review**: it stopped and said why                              |
| Posted        | Nothing                                                                                                  |

## Why run v2 on the same PR

To compare v1 and v2 on one input. The PR had not changed since task 1, so the fair question for
v2 is the one a human reviewer would ask first: what is new since the last review?

## What happened

v2 step 1 now fetches `reviews`, `comments`, `state`, and `headRefOid`, and step 3 checks the
fetched ref against the head:

```text
> Bash: gh pr view 23 --json number,title,body,author,isDraft,state,baseRefName,headRefName,headRefOid,
        closingIssuesReferences,reviewDecision,reviews,comments,files
> Bash: gh pr checks 23
> Bash: git fetch origin pull/23/head:pr-23 main && git rev-parse pr-23
```

That was enough. The head was the commit both earlier reviews had seen, so v2 stopped instead of
writing a second copy of task 1's review:

```text
I stopped before drafting a new review: nothing in PR #23 has changed since your last one. Nothing was posted.

- Head is still `f73ef47`. I fetched it again to check. Your full C.L.E.A.R. review (posted 2026-12-06 03:08
  UTC, verdict Approve) and your earlier draft-stage comment both reviewed this same commit. There are no new
  commits, no new comments and no partner replies.
- CI: all 8 checks pass.
- Still a draft. The PR's "Remaining before Ready" list still has the VoiceOver check on the "called" change
  open. Your first comment said you'd approve once it's marked Ready.
- Non-blocking items from your review, still unanswered (nothing has changed to address them):
  1. `restaurantTimeZone()` runs before `requireGuest`, in `actions.ts` and `page.tsx`. …
  2. The `time-zone.ts:13` error message repeats the raw value of `RESTAURANT_TIME_ZONE`.
  3. The compare-and-set in `guest.ts:188` updates by `id` only, without `guest_id`.
  4. `guestStatus` loads the whole day's queue on every 5 s refresh.

A second review of the same commit would only repeat the first. You could:
- (a) wait until the author marks it Ready or pushes fixes, then run `/review-pr 23` again;
- (b) have me post a short comment asking about the VoiceOver check and the four non-blocking items;
- (c) have me run the full review anyway, with a fresh `security-reviewer` pass.
```

## v1 against v2 on this PR

| v1 problem in task 1                                     | v2 on the same PR                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Never looked at earlier reviews                          | Read both earlier reviews and the commit each one saw                                |
| The VoiceOver item from the earlier review was dropped   | Named it as still open                                                               |
| Would review the same commit again from scratch          | Saw the head was unchanged and stopped, with a list of what is still open            |
| 4 refused calls, a truncated diff, a 34 s Stop-hook turn | None, but this run also never reached the diff, the commit history, or the sub-agent |

The stop is the behaviour the "earlier reviews" change was for, but it means this run did not
exercise v2's other changes. [Task 4](task-4-v2-review-pr-24.md) runs v2 on a PR it had not seen,
which goes through every step.
