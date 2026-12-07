# Integrated architecture

```mermaid
flowchart TD
 Phone[Phone Home / Task / Focus] --> WF[Workflow + G0]
 Demo[Offline Demo V1] --> WF
 WF --> Provider[Local Backend Provider Adapter]
 Provider --> Replay[Explicit Replay]
 Provider --> Live[AgentArts Runtime - controlled Live]
 WF --> Confirm[User confirmation]
 Confirm --> Store[Phone Task / Action persistence]
 Store --> Card[FirstStepCard]
 Store --> Watch[Watch V3.3 projection / event queue]
 Watch --> ACK[Phone validates event and ACK]
 Research[Research M1 / M2] --> Boundary[Loopback Replay boundary - abstain only]
 Boundary --> WF
 KB[Local KB approved subset] --> Demo
```

The graph distinguishes architectural paths from device verification. Watch delivery is NOT_VERIFIED; MOCK_WATCH is an isolated simulation. Research does not authorize execution. KB approvals are not expanded by integration.
