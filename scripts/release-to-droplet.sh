#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

APP_DIR="${DO_APP_DIR:-/opt/jxbidding}"
DO_HOST="${DO_HOST:-}"
DO_USERNAME="${DO_USERNAME:-root}"
DO_PORT="${DO_PORT:-22}"
DO_ENV_FILE="${DO_ENV_FILE:-.env.docker}"
SSH_KEY_FILE="${DO_SSH_KEY_FILE:-${DO_SSH_PRIVATE_KEY_FILE:-}}"
BUILD_TIMESTAMP="${APP_BUILD_TIMESTAMP:-$(date -u +"%Y-%m-%dT%H:%M:%SZ")}"
APP_GIT_SHA="${APP_GIT_SHA:-$(git rev-parse HEAD)}"

usage() {
  cat <<'EOF'
Usage: scripts/release-to-droplet.sh [release-label]

Required environment:
  DO_HOST                  Droplet host or IP address.

Optional environment:
  DO_USERNAME              SSH user. Default: root
  DO_PORT                  SSH port. Default: 22
  DO_APP_DIR               Remote app directory. Default: /opt/jxbidding
  DO_ENV_FILE              Remote docker env file. Default: .env.docker
  DO_SSH_KEY_FILE          SSH private key path for key-based auth.
  DO_SSH_PRIVATE_KEY_FILE  Alias for DO_SSH_KEY_FILE.
  SSHPASS                  Password for sshpass-based auth fallback.
  APP_GIT_SHA              Override git SHA recorded in the release metadata.
  APP_BUILD_TIMESTAMP      Override build timestamp recorded in release metadata.

If no release label is provided, one is generated from UTC time, git SHA,
and a "-dirty" suffix when the workspace has uncommitted changes.
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ -z "$DO_HOST" ]]; then
  echo "DO_HOST is required. Example: DO_HOST=68.183.100.21 scripts/release-to-droplet.sh"
  exit 1
fi

dirty_suffix=''
if [[ -n "$(git status --short --untracked-files=no)" ]]; then
  dirty_suffix='-dirty'
fi

default_release="manual-$(date -u +"%Y%m%d-%H%M%S")-${APP_GIT_SHA:0:7}${dirty_suffix}"
APP_RELEASE="${1:-${APP_RELEASE:-$default_release}}"

SSH_OPTIONS=(-o StrictHostKeyChecking=no -p "$DO_PORT")
RSYNC_RSH=(ssh -o StrictHostKeyChecking=no -p "$DO_PORT")

if [[ -n "$SSH_KEY_FILE" ]]; then
  SSH_OPTIONS+=(-i "$SSH_KEY_FILE")
  RSYNC_RSH+=( -i "$SSH_KEY_FILE")
fi

run_ssh() {
  if [[ -n "$SSH_KEY_FILE" ]]; then
    ssh "${SSH_OPTIONS[@]}" "${DO_USERNAME}@${DO_HOST}" "$@"
    return
  fi

  if [[ -n "${SSHPASS:-}" ]]; then
    if ! command -v sshpass >/dev/null 2>&1; then
      echo "SSHPASS is set, but sshpass is not installed. Install sshpass or use DO_SSH_KEY_FILE."
      exit 1
    fi

    sshpass -e ssh "${SSH_OPTIONS[@]}" "${DO_USERNAME}@${DO_HOST}" "$@"
    return
  fi

  ssh "${SSH_OPTIONS[@]}" "${DO_USERNAME}@${DO_HOST}" "$@"
}

run_rsync() {
  if [[ -n "$SSH_KEY_FILE" ]]; then
    rsync -az --delete \
      --exclude '.env' \
      --exclude '.env.docker' \
      --exclude '.git/' \
      --exclude 'node_modules/' \
      --exclude 'mobile/node_modules/' \
      --exclude '.next/' \
      --exclude 'dist/' \
      --exclude 'coverage/' \
      --exclude 'storage/' \
      -e "${RSYNC_RSH[*]}" \
      ./ "${DO_USERNAME}@${DO_HOST}:${APP_DIR}/"
    return
  fi

  if [[ -n "${SSHPASS:-}" ]]; then
    if ! command -v sshpass >/dev/null 2>&1; then
      echo "SSHPASS is set, but sshpass is not installed. Install sshpass or use DO_SSH_KEY_FILE."
      exit 1
    fi

    sshpass -e rsync -az --delete \
      --exclude '.env' \
      --exclude '.env.docker' \
      --exclude '.git/' \
      --exclude 'node_modules/' \
      --exclude 'mobile/node_modules/' \
      --exclude '.next/' \
      --exclude 'dist/' \
      --exclude 'coverage/' \
      --exclude 'storage/' \
      -e "${RSYNC_RSH[*]}" \
      ./ "${DO_USERNAME}@${DO_HOST}:${APP_DIR}/"
    return
  fi

  rsync -az --delete \
    --exclude '.env' \
    --exclude '.env.docker' \
    --exclude '.git/' \
    --exclude 'node_modules/' \
    --exclude 'mobile/node_modules/' \
    --exclude '.next/' \
    --exclude 'dist/' \
    --exclude 'coverage/' \
    --exclude 'storage/' \
    -e "${RSYNC_RSH[*]}" \
    ./ "${DO_USERNAME}@${DO_HOST}:${APP_DIR}/"
}

echo "Releasing ${APP_RELEASE} to ${DO_USERNAME}@${DO_HOST}:${APP_DIR}"

run_ssh "mkdir -p '$APP_DIR'"
run_rsync
run_ssh "cd '$APP_DIR' && export APP_RELEASE='$APP_RELEASE' APP_GIT_SHA='$APP_GIT_SHA' APP_BUILD_TIMESTAMP='$BUILD_TIMESTAMP' && bash ./scripts/deploy-on-droplet.sh"