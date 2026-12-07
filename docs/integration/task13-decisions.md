# TASK-13 integration decisions (2026-12-07)

Candidate starts from GitHub main 3670f3d. Workflow Submit 5dc48a5 supplies the phone, Channel U backend, persistence, tests and captured evidence. Demo 7e4e8d5 supplies docs/demo-v1. Source histories are retained locally; no unrelated-history merge is performed.

Eight Demo TypeScript snapshots were byte-identical after newline normalization to the Workflow phone modules. Demo now imports those modules and the shared test fixture directly. Originals remain on their source branch. Initial assembled suite: 311/311 PASS; shared-module Demo regression: 37/37 PASS. These are offline tests, including synthetic Live transport; no new cloud inference was made.

Candidate is local and not release approved. Watch V3.3 adaptation, Phone UX comparison, Modeling boundary integration, knowledge approval/source audit, media provenance, builds and full release audit remain in progress. Existing Live captures are preserved as historical evidence, not new calls. No signing material or machine SDK configuration was copied.
