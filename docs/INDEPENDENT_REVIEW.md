# Independent review

Some changes are too dangerous to reach production on their author's word alone: the operator policy, the tool gate, authentication, IAM and deploy roles, and the workflows that ship them. The list lives in `.github/independent-review-paths.txt`.

## What the automated check does

The `Independent review` workflow runs on every pull request into `develop` or `main`. If no changed file matches the list, it passes. Otherwise it passes only when there is a comment from someone with write access to the repository (checked with the collaborator permission API for the comment's author), or listed in `.github/independent-reviewer-logins.txt`, which is read from the base branch like the path list. Association labels such as member or contributor are not used: the Actions token reports the owner's account as a contributor, and the repository is public, so any past committer would count. The comment must have this exact first line, naming the full head commit:

```
Independent review: pass <full 40 character head commit>
```

A new push changes the head commit, so an earlier pass no longer counts. To re-run the check by hand after a pass comment: `gh api -X POST repos/AnthusAI/Chatticus/actions/runs/<run id>/rerun-failed-jobs`, taking the run id from the check's details link. The workflow reads the script and the path list from the base branch through the API, never from the pull request, so a pull request cannot loosen the list or the script. The workflow file itself is the pull request's own copy: the `pull_request_target` trigger never started in this repository, so it is not used. A pull request that rewrites `.github/workflows/independent-review.yml` therefore controls its own check, and nothing fails: the reviewer must read the diff of that file. Closing this gap is Kanbus `chatticus-06878a31-f294-43a1-b7d7-da1f4fe31e6a`. A review comment re-runs the check only once the workflow is on `main`, because comment events always run the default branch's copy.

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
