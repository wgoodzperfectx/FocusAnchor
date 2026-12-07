# Phone–Watch Integration Contract — P0 2026-12-06

本文记录当前代码，不新增协议。手机为 Task/Action 的权威状态源；Watch 为缓存与用户反馈端。Channel U Planner、确认及持久化仍归既有 Workflow 与手机服务。Runtime Key 不参与设备协议。

## 传输与对象

- `WatchSyncService.ets` 使用分布式 KV store `focux_watch_sync`。
- `tasks_sync`：JSON `{source:"phone", updatedAt:number, tasks:StudyTask[]}`。任务中的 `focusStep` 携带 taskId、actionId、text、status、order、updatedAt、revision、generationSource、appliedEventIds；任务可携带 plannerProvider。
- `action_events_sync`：Watch-owned `WearActionEvent[]`，手机按 `SyncProtocol.pendingActionEvents` 过滤合法、未 ACK 且去重的事件。
- `action_acks_sync`：Phone-owned `{eventId,status,currentRevision?}[]`。ACK 是对应事件的裁决，不是任务投递回执。
- `language_sync` 沿用可选语言同步。闪念 keys 不属于本轮任务行动闭环。

## 操作与成功语义

| 操作 | 现有路径 | 成功与失败语义 |
|---|---|---|
| Task Delivery | 手机 `pushTasksToWatch` 写入 tasks_sync；Watch `refreshFromSync` → applyTaskList → persistLocal | KV put 成功只代表本地写入；当前没有独立 Task Received / delivery ACK，不得宣称真实手表已收件 |
| Task Received | Watch 读取 source=phone 的 bundle 并缓存 | UI 本地显示不构成手机可观察的端到端回执；REAL_DEVICE_VERIFIED 待验 |
| Start | type=start，ready → in_progress | 手机裁决并持久化后 applied，Action revision +1；不合法状态 conflict |
| Pause | type=pause | Action 为 in_progress 时 session_only；暂停属于 Focus Session，不把 Action 标成完成 |
| Resume | type=resume | in_progress 时 session_only；与 Pause 对应的 Session 状态恢复，不新建 Action |
| Complete | type=complete | 匹配 task/action/revision 后标完成并 revision +1；不能用 pause 替代 |
| Change | type=change | needs_step：仅请求更换步骤，不自动完成或创建下一步 |

事件格式：`{eventId,taskId,actionId,baseRevision,type,origin:"watch",createdAt}`。类型沿用 start/resume/pause/complete/change。手机 reducer `ActionLogic.applyActionEventToTasks` 是最终裁决方，AppState 的既有事务处理 Session 与任务保存；本轮未修改该状态机或同步实现。

## 版本、幂等与重连

- 权威并发版本是 Action revision；actionId 不匹配或旧 baseRevision 返回 conflict，不覆盖新 Action。
- appliedEventIds 识别已应用的 start/complete 重复事件；bounded history 保留近期事件。更久的重复事件仍会被旧版本拒绝，不能依赖无限期历史。
- WearSyncQueue 在发送前持久化队列/序号；同 action/revision/type 的重试复用原 eventId。离线或没有 ACK 时保留待发送项，不自行声称成功。
- 手机事件处理抛错时不发 ACK；Watch 后续重连继续同事件重试。手机保存成功但 ACK 丢失：重复事件返回 duplicate，避免推进两次。
- applied、duplicate、session_only 是已处理；conflict、missing、needs_step 是裁决拒绝/需要下一步。Watch 对匹配 ACK 都移除待发项，拒绝会显示冲突/需要建议，不能当成功完成继续重试同一失效操作。
- Watch `shouldAdoptPhoneProjection` 当前仅校验 source=phone，不以 updatedAt 单独拒绝旧 bundle；updatedAt 是投影时间，不是完备的全局版本协议。乱序 bundle、同账号多设备恢复及断线收敛仍需真实设备专项验证。
- 没有新设计 Task Received ACK，也没有伪造 ACK 补缺口。Workflow 的本地确认/排队状态不能替代设备收到任务。

## 证据等级与待验

- LOCAL_REPLAY_VERIFIED：phone-watch-contract-integration.test.mjs、sync-protocol.test.mjs、action-events.test.mjs、focus-session.test.mjs 覆盖丢失 ACK、幂等、旧版本、Session pause/resume、完成及离线队列。
- MOCK_WATCH_VERIFIED：WearMockReceiver 和 wear-mock-receiver.test.mjs 支持 MOCK_PENDING_RETRY、MOCK_APPLIED_ACK、MOCK_DUPLICATE_ACK、MOCK_CONFLICT_ACK。Mock 独立于真实 KV；Mock 本地暂停/版本演示不代替生产 session_only 的协议验收；历史 Huawei_Wearable UI 验收可见 2026-12-01 本地记录。本轮仅重跑自动化，未新增手表 UI 验收。
- REAL_DEVICE_VERIFIED：未完成。当前本机模拟器无已配对的分布式协同环境。需要支持该分布式 KV 能力的实际手机/手表、兼容应用签名与 bundle、同账号/设备信任及授权；登录、信任和签名配置由负责人处理。届时验证任务显示、手机可观察收件证据、反馈 ACK、断网重连和新旧投影顺序。

实现位置：entry/.../WatchSyncService.ets、SyncProtocol.ts、ActionLogic.ts、AppState.ets；wear/.../pages/Index.ets、WearSyncQueue.ts、WearMockReceiver.ts。未修改这些设备协议源码。
