#!/bin/sh
# Has a Mac from macOS 26 on understand sentences with the phone's own code (ios/Ears.swift). The system's voice makes
# them, into files: nothing is heard and no microphone is used. The first time it loads Apple's model of the language.
#   sh app/phone/voice/try.sh zh-Hans Tingting 'names,to,know' 谁在等我 全部暂停
set -eu
cd "$(dirname "$0")"
lang=$1 voice=$2 names=$3
shift 3
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
swiftc -O -o "$dir/try" ios/Ears.swift try/main.swift
n=0
for text; do
  n=$((n + 1))
  say -v "$voice" -o "$dir/$(printf %02d $n).aiff" "$text"
done
"$dir/try" "$lang" "$names" "$dir"/*.aiff
