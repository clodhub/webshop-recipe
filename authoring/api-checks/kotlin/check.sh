#!/bin/zsh
# Compiles the generated Kotlin types of the shop API with the check program on the JVM, then decodes and writes back every
# fixture. Gradle's caches and the build stay in the session's temporary folder; add --offline to use only cached plugins.
set -e
here=${0:A:h}
out=${TMPDIR:-/tmp}/webshop-api-kotlin-check
gradle -p "$here" --project-cache-dir "$out/gradle" -PbuildRoot="$out/build" -Pkotlin.project.persistent.dir="$out/kotlin" --console=plain --quiet "$@" run
