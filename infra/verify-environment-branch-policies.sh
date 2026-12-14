#!/bin/sh
# Fails unless staging and production allow deployments from main only, development from develop only, and none
# has a required reviewer or a wait timer. Needs repository admin read access, so run it from an admin's shell.
set -eu

repository="${CHATTICUS_REPOSITORY:-AnthusAI/Chatticus}"
failures=0

check_environment() {
  environment_name="$1"
  expected_branch="$2"
  environment_json=$(gh api "repos/${repository}/environments/${environment_name}")
  policy_json=$(gh api "repos/${repository}/environments/${environment_name}/deployment-branch-policies")

  custom_policies=$(echo "$environment_json" | jq -r '.deployment_branch_policy.custom_branch_policies // false')
  branch_names=$(echo "$policy_json" | jq -r '[.branch_policies[].name] | sort | join(",")')
  reviewer_count=$(echo "$environment_json" | jq '[.protection_rules[] | select(.type == "required_reviewers")] | length')
  wait_timer_count=$(echo "$environment_json" | jq '[.protection_rules[] | select(.type == "wait_timer")] | length')

  if [ "$custom_policies" != "true" ] || [ "$branch_names" != "$expected_branch" ]; then
    echo "FAIL ${environment_name}: allowed branches are '${branch_names}' (custom policies: ${custom_policies}); expected exactly '${expected_branch}'"
    failures=$((failures + 1))
  fi
  if [ "$reviewer_count" != "0" ] || [ "$wait_timer_count" != "0" ]; then
    echo "FAIL ${environment_name}: has ${reviewer_count} reviewer rule(s) and ${wait_timer_count} wait timer(s); approvals and timers are forbidden"
    failures=$((failures + 1))
  fi
  echo "checked ${environment_name}: branches '${branch_names}', reviewers ${reviewer_count}, wait timers ${wait_timer_count}"
}

check_environment staging main
check_environment production main
check_environment development develop,main

if [ "$failures" -ne 0 ]; then
  exit 1
fi
echo "All environment branch policies are as required."
