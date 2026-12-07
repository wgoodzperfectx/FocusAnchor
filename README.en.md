# FocusAnchor integration candidate

HarmonyOS phone/watch prototype for task initiation and resumption. AgentArts provides the formal Agent/Workflow; a controlled local backend isolates Runtime credentials and execution; Replay is reproducible offline and Mock stays explicitly labeled.

The candidate combines Workflow V2.2.2, Channel U, user confirmation, phone-owned Task/Action persistence, Demo V1 and Watch V3.3. Demo imports the phone Workflow modules. MOCK_WATCH has an isolated page. The experimental DecisionEngine lives in research and is not connected to production intervention.

Run with Node 24:

```sh
node --test --test-timeout=90000 tests/*.test.mjs docs/demo-v1/*.test.mjs
python tests/test_wear_v33_assets.py
node docs/demo-v1/run-demo.mjs A --confirm-step
```

See docs/demo-v1/demo-v1-demo-guide.md and docs/evidence/workflow-v222-status.md. Existing Live captures are historical evidence; no new cloud call is implied. Current phone/watch HAP builds pass unsigned. Candidate device UI, paired ACK, real heart rate and signing identity remain NOT_VERIFIED. Knowledge archive and 37 entry hashes match the existing local Demo approval overlay. The owner confirmed public distribution of all 52 registered media files; publication is subject to the release review. Preserve the source research and experimental branches. Do not merge main or rewrite remote history.
