#!/bin/zsh
# Compiles the generated Swift types of the shop API with the check program, then decodes and writes back every fixture.
# Run from anywhere; the program is built in the session's temporary folder.
set -e
recipe=${0:A:h:h:h:h}
out=${TMPDIR:-/tmp}/webshop-api-swift-check
swiftc -swift-version 6 -o "$out" "$recipe"/implementation/apple/Sources/ShopAPI/*.swift "$recipe/authoring/api-checks/swift/main.swift"
"$out" "$recipe/implementation/tests/fixtures/api/v1"
