#!/usr/bin/env bash

set -euo pipefail

BACKEND_BASE_URL="${BACKEND_BASE_URL:-http://127.0.0.1:4000/api}"
PROXY_BASE_URL="${PROXY_BASE_URL:-}"
FRONTEND_BASE_URL="${FRONTEND_BASE_URL:-http://127.0.0.1:3000}"
EXPECTED_GIT_SHA="${EXPECTED_GIT_SHA:-}"
EXPECTED_RELEASE="${EXPECTED_RELEASE:-}"
REQUIRE_PROXY="${REQUIRE_PROXY:-false}"

TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

LAST_STATUS=''
LAST_HEADERS=''
LAST_BODY=''

log() {
  printf '==> %s\n' "$1"
}

fail() {
  printf 'Smoke check failed: %s\n' "$1" >&2
  if [[ -n "$LAST_HEADERS" && -f "$LAST_HEADERS" ]]; then
    printf '\n--- headers ---\n' >&2
    cat "$LAST_HEADERS" >&2
  fi
  if [[ -n "$LAST_BODY" && -f "$LAST_BODY" ]]; then
    printf '\n--- body ---\n' >&2
    cat "$LAST_BODY" >&2
    printf '\n' >&2
  fi
  exit 1
}

perform_request() {
  local name="$1"
  local method="$2"
  local url="$3"
  local body="${4:-}"
  local safe_name

  safe_name="${name//[^a-zA-Z0-9_.-]/_}"
  LAST_HEADERS="$TEMP_DIR/${safe_name}.headers"
  LAST_BODY="$TEMP_DIR/${safe_name}.body"

  if [[ -n "$body" ]]; then
    LAST_STATUS="$(curl -sS -o "$LAST_BODY" -D "$LAST_HEADERS" -w '%{http_code}' -X "$method" "$url" -H 'Accept: application/json, text/html' -H 'Content-Type: application/json' --data "$body")"
    return
  fi

  LAST_STATUS="$(curl -sS -o "$LAST_BODY" -D "$LAST_HEADERS" -w '%{http_code}' -X "$method" "$url" -H 'Accept: application/json, text/html')"
}

assert_status() {
  local expected="$1"
  local label="$2"

  if [[ "$LAST_STATUS" != "$expected" ]]; then
    fail "$label returned HTTP $LAST_STATUS (expected $expected)"
  fi
}

assert_status_in() {
  local label="$1"
  shift

  local expected
  for expected in "$@"; do
    if [[ "$LAST_STATUS" == "$expected" ]]; then
      return
    fi
  done

  fail "$label returned HTTP $LAST_STATUS (expected one of: $*)"
}

assert_header_present() {
  local header_name="$1"

  if ! grep -Eiq "^${header_name}:" "$LAST_HEADERS"; then
    fail "missing required header ${header_name}"
  fi
}

assert_header_contains() {
  local header_name="$1"
  local expected="$2"

  if ! grep -Eiq "^${header_name}:.*${expected}" "$LAST_HEADERS"; then
    fail "header ${header_name} did not contain expected value: ${expected}"
  fi
}

assert_body_contains() {
  local expected="$1"
  local label="$2"

  if ! grep -Fq "$expected" "$LAST_BODY"; then
    fail "$label did not include expected text: $expected"
  fi
}

log "Checking direct backend liveness"
perform_request backend_live GET "${BACKEND_BASE_URL}/health/live"
assert_status 200 "direct backend liveness"
assert_header_present 'x-request-id'
assert_body_contains '"status":"ok"' 'direct backend liveness body'

log "Checking direct backend readiness"
perform_request backend_ready GET "${BACKEND_BASE_URL}/health/ready"
assert_status 200 "direct backend readiness"
assert_header_present 'x-request-id'
assert_body_contains '"dependencies"' 'direct backend readiness body'

if [[ -n "$EXPECTED_GIT_SHA" ]]; then
  assert_body_contains "$EXPECTED_GIT_SHA" 'direct backend readiness body'
fi

if [[ -n "$EXPECTED_RELEASE" ]]; then
  assert_body_contains "$EXPECTED_RELEASE" 'direct backend readiness body'
fi

AUTH_BASE_URL="$BACKEND_BASE_URL"

if [[ -n "$PROXY_BASE_URL" ]]; then
  log "Checking proxied backend readiness"
  perform_request proxied_ready GET "${PROXY_BASE_URL}/health/ready"
  assert_status 200 "proxied backend readiness"
  assert_header_present 'x-request-id'
  AUTH_BASE_URL="$PROXY_BASE_URL"
elif [[ "$REQUIRE_PROXY" == "true" ]]; then
  fail 'proxy validation is required but PROXY_BASE_URL is not configured'
fi

log "Checking frontend login route"
perform_request frontend_login GET "${FRONTEND_BASE_URL}/login"
assert_status 200 "frontend login route"
assert_header_contains 'content-type' 'text/html'
assert_body_contains '<title>' 'frontend login body'

log "Checking public vehicle search route"
perform_request frontend_vehicle_search GET "${FRONTEND_BASE_URL}/vehicle-search"
assert_status 200 "frontend vehicle search route"

log "Checking auth route with an expected invalid login"
perform_request auth_invalid_login POST "${AUTH_BASE_URL}/auth/login" '{"email":"deploy-smoke@example.com","password":"invalid-password"}'
assert_status_in 'invalid login smoke check' 400 401
assert_header_present 'x-request-id'

log "Production smoke checks passed"