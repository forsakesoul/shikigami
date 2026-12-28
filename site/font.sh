#!/bin/sh
# Cuts the display font down to the characters in the headings. Needs uv and the full font:
# https://github.com/google/fonts/tree/main/ofl/wdxllubrifontsc (SIL Open Font License, assets/OFL.txt)
set -e
cd "$(dirname "$0")"
bun build.ts --glyphs > assets/display.txt
uv run --no-project --with fonttools --with brotli pyftsubset "$1" --text-file=assets/display.txt --flavor=woff2 --layout-features='*' --output-file=assets/display.woff2
