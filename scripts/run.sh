#!/bin/bash
set -e
cd "$(dirname "$0")/../app"
npm run tauri build
open -g src-tauri/target/release/bundle/macos/Companion.app