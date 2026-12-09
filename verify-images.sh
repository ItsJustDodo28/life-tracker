#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

compose=(docker compose -f compose.yaml -f compose.backup.yaml)
config=$("${compose[@]}" config --format json)
public_key=/root/.config/life-tracker/signing/cosign.pub

if [[ $(cosign verify --help) == *--rekor-threshold* ]]; then
  log_check=(--rekor-threshold=0)
else
  log_check=(--insecure-ignore-tlog=true)
fi

for service in frontend api db; do
  ref=$(jq -er --arg service "$service" '.services[$service].image' <<< "$config")
  expected="^localhost:5000/life-tracker/${service}@sha256:[a-f0-9]{64}$"

  if [[ ! "$ref" =~ $expected ]]; then
    printf 'FAIL %s needs a digest-pinned image in its Zot repository\n' "$service" >&2
    exit 1
  fi

  cosign verify --allow-http-registry --key "$public_key" \
    "${log_check[@]}" --output text "$ref" >/dev/null
  printf 'PASS %s signature verified\n' "$service"
done
if (( $# == 0 )); then
  exit 0
fi

if (( $# != 1 )) || [[ "$1" != frontend && "$1" != api ]]; then
  echo 'Usage: bash verify-images.sh [frontend|api]' >&2
  exit 2
fi

target=$1
target_ref=$(jq -er --arg service "$target" '.services[$service].image' <<< "$config")
docker pull "$target_ref"

printf 'services:\n  %s:\n    image: "%s"\n' "$target" "$target_ref" |
  "${compose[@]}" -f - up -d --no-deps --no-build --pull never \
    --wait --wait-timeout 45 "$target"

container=$("${compose[@]}" ps -q "$target")
running_ref=$(docker inspect --format '{{.Config.Image}}' "$container")
if [[ "$running_ref" != "$target_ref" ]]; then
  printf 'FAIL %s is running %s\n' "$target" "$running_ref" >&2
  exit 1
fi

if [[ "$target" == api ]]; then
  docker exec life-tracker-frontend-1 nginx -s reload
fi

curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 \
  --cacert /root/.config/life-tracker/tls/ca.crt \
  https://10.0.2.15/api/health |
  jq -e 'select(.status == "ok" and .database == "reachable")'

printf 'PASS %s running the verified digest\n' "$target"
