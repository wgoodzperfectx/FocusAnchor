# Workflow V2.2.2 review snapshot — 2026-12-07

This branch isolates the Workflow / Channel U implementation for local review. It does not merge the parallel Demo V1 branch, UI/UX worktrees or modeling research. No GitHub push or release is part of this snapshot.

## Capability and evidence

| Capability | Status | Evidence / limit |
|---|---|---|
| Independent V2.2.2 AgentArts Trial | LIVE_AGENT_VERIFIED | E21/E28/E29: three successful calls; verbatim final-text captures in `docs/local-demo/p0-v222-trial-raw-2026-12-06.jsonl` |
| Phone normal task entry → backend → V2.2.2 → confirmation → saved first step | PHONE_LIVE_E2E_VERIFIED | One real call on 2026-12-07, HTTP 200, 22.368 s, four-step STEP; terminal capture in `docs/local-demo/p0-v222-phone-live-capture-2026-12-07.jsonl` |
| Restart recovery | PHONE_UI_VERIFIED | Pura 90 Pro emulator: same Task/Action, real provider source and in_progress revision 2 survived force-stop/restart; device artifacts retained locally |
| USER_SUPPORT and RESUMED_EXISTING | PHONE_UI_VERIFIED | Local Workflow paths, no extra model invocation or duplicate Action; these are not additional cloud result types |
| Parser, mapping, confirmation and failure safety | LOCAL_REPLAY_VERIFIED | `node --test tests/*.test.mjs`; captures are replayed offline, not new cloud calls |
| Watch receiver and ACK queue | MOCK_WATCH_VERIFIED | Isolated Mock receiver and automated contract tests; never a real delivery ACK |
| Paired phone/watch delivery | NOT_VERIFIED | No paired physical devices; see `docs/architecture/phone-watch-integration-contract-2026-12-06.md` |
| M1/M2 production inference | NOT_VERIFIED | Channel U bypasses M1/M2; replay adapters and MOCK_INTERVENE do not establish production inference |
| DeepSeek candidate | EXPERIMENTAL | Offline adapter tests only; not the accepted Live path |
| Public publication | BLOCKED | Historical machine path and incomplete historical media/provenance review; public remote main has unrelated history |

```mermaid
flowchart LR
  P[Phone normal task entry] --> W[Local Workflow and authorization]
  W --> B[Controlled HTTP Planner backend]
  B --> A[AgentArts V2.2.2 Runtime]
  A --> J[Strict SSE / JSON / Schema / ID validation]
  J --> W
  W --> C[User confirmation]
  C --> S[Phone Task / Action persistence and FirstStepCard]
```

Runtime credentials remain in the controlled backend. The phone receives only a separate local pairing token. A model response cannot confirm a plan or mint local Action IDs. The backend Planner-only endpoint does not own phone Task persistence. Live errors do not silently become Mock success.

## Reproduce without network

Use Node 24 (the verified environment used Node 24.13.0):

```sh
node --test tests/*.test.mjs
node scripts/focusanchor-demo-server.mjs
```

The server binds `127.0.0.1:8765`, advertises Mock/Replay, and prints a local pairing token. Do not store this token or Runtime keys in Git. To reach it from a local HarmonyOS emulator:

```sh
hdc -t <device-id> rport tcp:8765 tcp:8765
```

Enter the local backend origin and pairing token in the normal phone task/help screen. Select Replay explicitly. Captured-response regression tests do not access cloud services.

## Controlled Live and rollback

Windows credential entry (hidden prompt, current-user DPAPI, refuses an existing file):

```powershell
powershell -NoProfile -File scripts/store-agentarts-runtime-inbound-key.ps1 -RuntimeProfile v222
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -Preflight -RuntimeProfile v222
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -AllowLiveOnce -RuntimeProfile v222
# 2026-12-13: explicit multi-request budget for demo capture (default remains off)
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -LiveBudget 3 -RuntimeProfile v222
```

The fixed v222 profile selects `focusanchorv222demo`; legacy selects `focusacnhordemov1`. Each Live server process permits an explicit budget (default 0; `-AllowLiveOnce` equals 1; `-LiveBudget 1..10` for a controlled demo) and never automatically retries. Stop any existing local server before changing profiles. Use `-RuntimeProfile legacy` to roll back locally; the old Runtime and old DPAPI file are preserved. A new Live call can incur fees and requires the project owner's applicable authorization.

The 2026-12-07 validation made one Runtime inference request. Platform overview displayed approximately 0.11万 Tokens, 0.06/20 cumulative CU and 0.00 daily CU; exact request token breakdown and cash charges were unavailable. These rounded/delayed counters do not prove zero cost. The stored terminal capture is not a verbatim full SSE export; the diagnostic trace separately established HTTP and terminal validation. No full SSE or status value has been fabricated.

## Build, packaging and publication boundaries

Keep signing material in its managed local location. This snapshot excludes the source worktree's machine-specific signing edits, private keys, HAPs, screenshots, raw logs, Postman state and deployment exports. Signed installation evidence from the source tree is separate from clean-worktree compilation. Build/check results for this isolation run are recorded outside Git under `10_Codex/reports/repository-consolidation/workflow-submit-20261207/`.

The repository retains its existing GPL-2.0 license text. This does not establish rights to every inherited visual asset or upstream contribution. Historical README material below the current status notices describes prior scope and is not proof of real device transport, heart-rate inference or current acceptance. Parallel Demo V1 content is deliberately excluded; no merge is performed.
