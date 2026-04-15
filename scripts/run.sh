#!/bin/bash
set -e
cd "$(dirname "$0")/../app"
xcodegen generate
xcodebuild -scheme Companion -configuration Debug build
open ~/Library/Developer/Xcode/DerivedData/Companion-*/Build/Products/Debug/Companion.app
