#!/bin/sh
# Store a new OpenAI key for ONE environment. The key is read from standard input, checked against the provider, then written
# as a SecureString together with its expiry date and label. It is never printed, logged or put on a command line.
# See docs/MODEL_KEY_ROTATION.md. Running functions pick the new value up within five minutes; no restart is needed.
set -eu

usage() {
  echo "usage: printf '%s' \"\$KEY\" | sh rotate-model-key.sh development|staging|production --label NAME --expires-on YYYY-MM-DD|none --yes [--dry-run]" >&2
  echo "  --label       the key's name in the OpenAI dashboard, for example chatticus-production" >&2
  echo "  --expires-on  the key's expiry date, or none" >&2
  echo "Credentials: profile chatticus-production, or CHATTICUS_AWS_PROFILE; region us-east-1." >&2
  exit 2
}

[ "$#" -ge 1 ] || usage
case "$1" in
  development | staging | production) ENVIRONMENT="$1" ;;
  *) usage ;;
esac
shift

LABEL=""
EXPIRES_ON=""
CONFIRMED=0
DRY_RUN=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --label) [ "$#" -ge 2 ] || usage; LABEL="$2"; shift ;;
    --expires-on) [ "$#" -ge 2 ] || usage; EXPIRES_ON="$2"; shift ;;
    --yes) CONFIRMED=1 ;;
    --dry-run) DRY_RUN=1 ;;
    *) usage ;;
  esac
  shift
done
[ -n "${LABEL}" ] && [ -n "${EXPIRES_ON}" ] || usage
case "${EXPIRES_ON}" in
  none) ;;
  [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
  *) echo "--expires-on must be YYYY-MM-DD or none" >&2; exit 2 ;;
esac
if [ "${CONFIRMED}" -ne 1 ] && [ "${DRY_RUN}" -ne 1 ]; then
  echo "Refusing to write without --yes (or use --dry-run)." >&2
  exit 2
fi

AWS_PROFILE="${CHATTICUS_AWS_PROFILE:-chatticus-production}"
AWS_REGION="us-east-1"
AWS_DEFAULT_REGION="us-east-1"
export AWS_PROFILE AWS_REGION AWS_DEFAULT_REGION

PREFIX="/chatticus/${ENVIRONMENT}/thin-turn"
KEY_PARAMETER="${PREFIX}/openai-api-key"
EXPIRES_PARAMETER="${KEY_PARAMETER}-expires-on"
LABEL_PARAMETER="${KEY_PARAMETER}-label"

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

KEY_FILE="$(mktemp)"
trap 'rm -f "${KEY_FILE}"' EXIT INT TERM
chmod 600 "${KEY_FILE}"
tr -d '\r\n' >"${KEY_FILE}"
[ -s "${KEY_FILE}" ] || fail "no key was given on standard input"

echo "==> Checking the AWS session for ${ENVIRONMENT} (profile ${AWS_PROFILE})"
aws sts get-caller-identity --query Account --output text >/dev/null || fail "aws credentials for profile ${AWS_PROFILE} are not usable; run aws login first"

echo "==> Checking the key with the provider (the value is not printed)"
STATUS="$(
  { printf 'header = "Authorization: Bearer '; cat "${KEY_FILE}"; printf '"\n'; } |
    curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -K - https://api.openai.com/v1/models
)" || fail "the provider could not be reached"
[ "${STATUS}" = "200" ] || fail "the provider answered ${STATUS} for this key; nothing was written"

LAST_FOUR="$(tail -c 4 "${KEY_FILE}")"
echo "    ok: key ending ${LAST_FOUR} is accepted, label ${LABEL}, expires ${EXPIRES_ON}"

if [ "${DRY_RUN}" -eq 1 ]; then
  echo "    (dry run) would write ${KEY_PARAMETER}, ${EXPIRES_PARAMETER} and ${LABEL_PARAMETER}"
  exit 0
fi

echo "==> Writing ${KEY_PARAMETER}"
aws ssm put-parameter --name "${KEY_PARAMETER}" --type SecureString --overwrite --value "file://${KEY_FILE}" >/dev/null
echo "==> Writing ${EXPIRES_PARAMETER} and ${LABEL_PARAMETER}"
aws ssm put-parameter --name "${EXPIRES_PARAMETER}" --type String --overwrite --value "${EXPIRES_ON}" >/dev/null
aws ssm put-parameter --name "${LABEL_PARAMETER}" --type String --overwrite --value "${LABEL}" >/dev/null

STORED_LAST_FOUR="$(aws ssm get-parameter --name "${KEY_PARAMETER}" --with-decryption --query 'Parameter.Value' --output text | tail -c 4)"
[ "${STORED_LAST_FOUR}" = "${LAST_FOUR}" ] || fail "the stored key does not end with the key that was given"
echo "==> Stored. Warm functions pick the new key up within five minutes."
