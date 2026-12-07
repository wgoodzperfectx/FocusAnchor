# Phone UX integration review

Candidate uses Workflow Submit's phone pages, descended from the shared V3.1 implementation. FocusContent embeds the workspace and refreshes on navigation; FlashNote sync labels distinguish local/pending/failure/ACK. StepSessionPage uses Channel U and preserves existing Action identity. Shared Task/Action persistence and confirmation remain the production authority. The older V3.1 pages must not overwrite these fixes. This is a source and automated-test decision; candidate phone UI is NOT_VERIFIED on a device.

Compared paths requiring retained Workflow updates:

- entry/src/main/ets/components/CompanionView.ets
- entry/src/main/ets/components/FloatBall.ets
- entry/src/main/ets/models/AppTypes.ets
- entry/src/main/ets/pages/AppTabs.ets
- entry/src/main/ets/pages/BackendDemoPage.ets
- entry/src/main/ets/pages/FocusPage.ets
- entry/src/main/ets/pages/GuidePage.ets
- entry/src/main/ets/pages/Index.ets
- entry/src/main/ets/pages/SettingsPage.ets
- entry/src/main/ets/pages/StepSessionPage.ets
- entry/src/main/ets/pages/UiReadModels.ts
- entry/src/main/ets/services/AgentArtsPlannerMapping.ts
- entry/src/main/ets/services/AgentArtsSse.ts
- entry/src/main/ets/services/AppState.ets
- entry/src/main/ets/services/BackendDemoClient.ets
- entry/src/main/ets/services/ChannelUHttpPlanner.ets
- entry/src/main/ets/services/FocusPauseIntent.ts
- entry/src/main/ets/services/StorageService.ets
- entry/src/main/ets/services/UiPreferenceStore.ets
- entry/src/main/ets/services/WorkflowV21AppService.ets
- entry/src/main/ets/services/WorkflowV21Contracts.ts
- entry/src/main/ets/services/WorkflowV21Mapping.ts
- entry/src/main/ets/services/WorkflowV21Mocks.ts
- entry/src/main/ets/services/WorkflowV21Router.ts
- entry/src/main/ets/services/WorkflowV21SnapshotStore.ts
- entry/src/main/ets/services/WorkflowV21Store.ets
- entry/src/main/ets/services/WorkflowV21Validation.ts
