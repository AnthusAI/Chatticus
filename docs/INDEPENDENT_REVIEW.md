# Independent review

Some changes are too dangerous to reach production on their author's word alone: the operator policy, the tool gate, authentication, IAM and deploy roles, and the workflows that ship them. The list lives in `.github/independent-review-paths.txt`.

## What the automated check does

The `Independent review` workflow runs on every pull request into `develop` or `main`. If no changed file matches the list, it passes. Otherwise it passes only when a comment from the repository owner, a member or a collaborator has this exact first line, naming the full head commit:

```
Independent review: pass <full 40 character head commit>
```

A new push changes the head commit, so an earlier pass no longer counts. The workflow runs from the base branch's copy of itself, its script and its path list, and never checks out the pull request, so a pull request cannot weaken its own gate. Editing the list, the script or any workflow is itself on the list.

There is no human approval step. The check only stops a review from being forgotten.

### What it does not stop

All threads act as one GitHub user, so a thread that decides to forge the pass comment can. A second GitHub identity for reviewers would close that; it is a decision for the owner and is not made yet. The rule is in `AGENTS.md`: an author thread never writes the pass comment on its own pull request.

## The reviewer

- **Who.** A separate thread that did not write the change. It receives the pull request link and the repository, not the author's summary or plan. It runs on the strongest available model, The owner agreed on 2026-12-12 to this exception to the Sonnet 5.5 rule, which still applies to implementation threads.
- **Who starts it.** When the check fails, the author thread asks the coordinator for a reviewer thread and waits for the comment. It does not review its own work.
- **What it reads.** The whole diff, the Gherkin that claims to cover it, and the callers of anything changed.
- **Questions it must answer in writing.**
  1. What fails open?
  2. What crosses an organization boundary?
  3. What untrusted text reaches a decision?
  4. What is logged or stored that should not be?
  5. What behaviour changed without a scenario?
  6. What happens on the first deploy to an environment with old data?
  7. What was announced in the description and is not in the diff?
- **Verdict.** One comment, first line either `Independent review: pass <full head commit>` or `Independent review: changes needed <full head commit>`, followed by what was checked, or by numbered findings with file and line. Findings are fixed in the pull request or filed in Kanbus with a link. Nothing is waved through in prose.
- **Limits.** The reviewer does not push to the author's branch and does not merge.

## Retroactive reviews

When risky code reached production without a review, run the same brief against it as it stands on `develop`, file one Kanbus issue per finding worth fixing, and report a five line summary to the owner.
