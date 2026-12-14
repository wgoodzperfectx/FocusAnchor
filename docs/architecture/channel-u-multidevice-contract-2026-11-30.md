# Channel U 与多端兼容接入（2026-11-30）

本轮授权范围：正常任务入口接入后端 Planner；手表独立 Mock 接收与反馈。沿用 Workflow 2.1.0 和既有 SyncProtocol，不调整 G0/M1/M2 算法，不修改云端 Prompt 或发布配置。

## 影响及状态源

`StepSessionPage.ets` 提供会话级 mock/replay/live 选择；`AppState.ets` 注入 `ChannelUHttpPlanner.ets`；`WorkflowV21AppService.ets` 继续持有本地 Workflow、确认和 tasks.json 投影。`StudyTask.plannerProvider` 为兼容性可选来源字段。后端新增 `/v1/planner`，只返回建议，既不确认也不写 Task/Action。独立 Demo 原有端点继续兼容，但不用于正常任务链路。

手机任务录入先创建目标 Task，尚无 Action；拆解生成待确认计划，接受后才由已有 Workflow 创建 Action。正常任务列表、Home 和 Focus 继续读手机状态源。后端没有第二份权威 Task；重启后手机已确认 Task 仍存在。未确认草稿只在 Workflow 存储中。

## HTTP Planner

POST `http://127.0.0.1:8765/v1/planner`；JSON `{mode: "replay"|"live", event: WorkflowEvent}`。Authorization 为本机配对令牌，绝不是 Runtime API Key。只允许配对的 Channel U 手机事件；拒绝过期事件、无授权范围、无效事件关联和非法模式。localhost 桥通过 hdc rport 访问，不对局域网开放。

200 返回 `{mode, outcome: PlannerOutcome}`。既有 Schema、sourceEventId/correlationId、provider/version、taskId 和计划版本均由手机 Workflow 验证。错误不降级为 Mock。2026-12-01 调整超时以容纳历史约 26 秒调用：Runtime Provider 45 秒、App 连接/读取 5/60 秒、手机 Workflow 65 秒，后端 Workflow 55 秒；无自动重试。修改计划暂不支持 HTTP Planner，安全失败；用户可拒绝后重新提交新任务。恢复已有行动使用同一 taskId；Action 身份仍由手机 Workflow 分配。

Replay 标记 `agentarts-e3-structure-replay`，Fixture 为历史响应结构重构，不是新平台推理或逐字原始 SSE。Live 标记 `agentarts-apikey-runtime`；后端默认关闭 Live，必须显式给出预算（`--allow-live-once` 等价 1 次，`--live-budget N` 为 1–10 次），在请求受理时消耗额度，即使失败也不重试。2026-12-13 起该预算是可配置的进程级上限；默认值仍为 0。Runtime Key 仅从后端环境读取。模式/配对令牌保留在进程内存，重启默认 Mock；切换模式仅在无待确认建议时提供。

## 手机／手表既有契约

任务投影为 `{source:"phone", updatedAt, tasks:StudyTask[]}`；Action 关键字段为 taskId/actionId/revision/text/status。手表提交 `WearActionEvent`，与手机 `SyncEvent` 对齐：eventId、taskId、actionId、baseRevision、type(start/resume/pause/complete/change)、origin(watch)、createdAt。手机是最终裁决方；持久化后 ACK，手表不能凭 KV put 成功宣称手机已应用。

ACK 为 `{eventId,status,currentRevision?}`。applied/duplicate/session_only 是已处理结果；conflict/missing/needs_step 是业务拒绝，不能当作完成。没有 ACK 或传输失败时保留同一 eventId 待重试；收到 ACK 才移除队列；旧 revision 不能覆盖新行动。pause 不是 complete；change 只请求换步，不自动完成旧行动。任务接收本身尚无独立端到端 delivery ACK，Workflow DELIVERED 不得从 KV put 推断。

`WearMockReceiver.ts` 是隔离模拟手机对端，复用 WearSyncQueue；手表首页“MOCK 接收任务”展示固定任务，反馈显示 MOCK_* ACK。模拟任务与反馈不写真实 KV，不跨重启持久化；退出 Mock 需重启手表 App。纯测试覆盖离线排队、重试、重复 ACK、过期 revision、暂停和完成。真实端到端 ACK 与 Mock ACK 必须分别报告。

Channel C 仍保留 ContextFeatures/InterventionDecision 接口；Channel U 不调用 M1/M2。Case C 的 MOCK_INTERVENE 标识保持原有语义。
