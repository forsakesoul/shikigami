#!/bin/sh
# Builds the site and puts it on https://shikigami.leeguoo.com. --dry-run uploads nothing.
set -e
cd "$(dirname "$0")"
bun build.ts
wrangler-accounts --profile leeguooooo-oauth deploy "$@"
