#!/usr/bin/env bash
# 一時的なネットワークエラー (Maven Central の 429 など) だけを再試行する。
# 使い方: bash scripts/ci/retry-transient.sh <command> [args...]
set -uo pipefail

if [[ "$#" -eq 0 ]]; then
  echo "usage: $0 <command> [args...]" >&2
  exit 2
fi

log=$(mktemp)
trap 'rm -f "$log"' EXIT

attempt=1
max_attempts=3
while true; do
  "$@" 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  if [[ "$status" -eq 0 ]]; then
    exit 0
  fi
  if [[ "$attempt" -ge "$max_attempts" ]] ||
     ! grep -qE 'status code 429|Too Many Requests|Could not GET .*Received status code 429' "$log"; then
    exit "$status"
  fi
  attempt=$((attempt + 1))
  delay=$((attempt * 30))
  echo "transient network error detected; retrying ($((attempt - 1))/$max_attempts) after ${delay}s" >&2
  sleep "$delay"
done
