#!/bin/sh
# Puts the server of the anonymous count on https://shikigami-stats.leeguoo.com. --dry-run uploads nothing.
set -e
cd "$(dirname "$0")"
case " $* " in *" --dry-run "*) ;; *) wrangler-accounts --profile leeguooooo-oauth d1 execute shikigami-stats --remote --yes --file schema.sql ;; esac
wrangler-accounts --profile leeguooooo-oauth deploy "$@"
