# FocusAnchor Demo V1

This branch extends the previously published workflow branch. The replay modules
are a snapshot kept under this directory for offline review. They do not change
the application modules, the shared contract, or the deployed runtime.
The course catalog and personal observations are synthetic. MCP uses loopback.
The V2.3 prompt has not been run against a live model in this review package.

Run from the repository root with Node.js 24:

```powershell
node docs/demo-v1/run-demo.mjs A --confirm-step
node docs/demo-v1/run-demo.mjs B --permit-tool --confirm-step
node docs/demo-v1/run-demo.mjs C
node docs/demo-v1/run-demo-v1-eval.mjs
$tests = Get-ChildItem docs/demo-v1 -Filter '*.test.mjs' | ForEach-Object FullName
node --test @tests
```

See [implementation notes](demo-v1-implementation-report.md) and the
[evaluation report](demo-v1-eval-report.md). Raw historical build and device
logs, private paths, vendor source PDFs, signing material and the original
archive are outside this review package.
