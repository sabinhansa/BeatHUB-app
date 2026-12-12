# Run from any directory after activating the pinned issue-4 toolchain.
& node (Join-Path $PSScriptRoot 'playground.mjs') @args
exit $LASTEXITCODE
