# Candidate regression — 2026-12-07

Node 24.13: `node --test --test-timeout=90000 tests/*.test.mjs docs/demo-v1/*.test.mjs` 327/327 PASS. Real 26-second delayed synthetic transport test retained. Wear focused regression 17/17 and transparent asset validation 9 PASS. Demo CLI A --confirm-step PASS (one Task/Action, simulated device). Original missing CLI argument attempt returned usage and was corrected in README.

DevEco 26 `assembleHap --mode module -p module=entry@default -p product=default --no-daemon`: BUILD SUCCESSFUL, all 33 tasks executed. Wear same command: BUILD SUCCESSFUL, all 34 tasks executed. CompileArkTS executed. Signing skipped; warnings retained in local logs. No simulator/physical-device installation or cloud invocation executed.

Local logs: project 10_Codex/reports/repository-consolidation/task13/{system-regression.log,entry-build.log,wear-build.log,demo-smoke.log}. Source branches and signing materials untouched.
