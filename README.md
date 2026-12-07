# FocusAnchor 集成候选

面向行动启动与任务恢复的 HarmonyOS 手机/手表原型。Hybrid Architecture：AgentArts 提供正式 Agent/Workflow，本地 Backend 控制 Runtime 边界，Replay 支持离线复现，Mock 明确标注。

本候选整合 Workflow V2.2.2、Channel U、用户确认、手机 Task/Action 持久化、Demo V1 与 Watch V3.3。Demo 和手机共用 Workflow 契约；模拟手表入口单独标记 MOCK_WATCH。Modeling DecisionEngine 仅保存在 research，外部泛化未通过的模型不进入生产主动介入。

## 本地复现

需要 Node 24 和 Python 3：

```sh
node --test --test-timeout=90000 tests/*.test.mjs docs/demo-v1/*.test.mjs
python tests/test_wear_v33_assets.py
node docs/demo-v1/run-demo.mjs A --confirm-step
```

详见 [Demo 指南](docs/demo-v1/demo-v1-demo-guide.md)、[Channel U 接入与历史 Live 证据](docs/evidence/workflow-v222-status.md)、[整合决策](docs/integration/task13-decisions.md)。Live 调用需要受控后端凭据与费用授权；离线测试不访问云服务。

## 验证边界

本轮 entry/wear 普通 HAP 构建成功，签名跳过。真实手表 ACK、真实心率、签名身份及候选设备 UI 均 NOT_VERIFIED。已有 Live 捕获保留为历史证据，不代表本轮新增平台验收。Knowledge Base 归档与37条覆盖表哈希匹配，审批仅限既有 Demo 范围。52 项媒体已获负责人公开分发确认；发布以审查分支和 PR 状态为准。

## 协作

从 GitHub main 建立的 codex/integration-candidate-20261207 为审查候选，禁止直接合并 main。来源 Workflow、Phone UX、Watch V3.4、Modeling 研究分支继续保留；V3.4 实验未并入。请从候选建专题分支，执行上述回归后按 PR 模板提交。GPL-2.0 见 LICENSE；媒体权利登记见 docs/integration/media-register.csv。
