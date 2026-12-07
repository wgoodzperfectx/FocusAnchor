# FocusAnchor Demo V1 实施报告

2026-12-06 · 交付目标 2026-12-08 · `codex/workflow-v21` · 起点 `8bd265b7f1c93ddb6cb9893b1837d20b356258cb`

**本地独立 Demo 可展示。** 在三个场景中，规则编排能给出一个可开始的小动作、在授权后用个人历史与一个只读工具定位课程资源，以及在用户想休息时结束交互。每个场景的实际输出可查看。候选 Prompt、平台 KB、云端 MCP 与手机集成分别保留各自的验收状态。

## 变更与接口

| 范围 | 本轮结果 | 证据 |
| --- | --- | --- |
| Skill、Intent、语气 | 就地增量修订 Skill 和引用。当前意愿优先，明确区分休息、支持、起步及完整规划。复用既有 Intent 文件。 | [Skill 修改报告](skill-change-report.md) |
| Knowledge Base V2.0 | 最新 ZIP 中 37 条进入本地 Approved 治理覆盖表。保留源包条目、原审核状态、分类、来源及文件哈希。13 条属于本地演示可检索范围。数据与检索资格分别核对。 | [治理报告](knowledge-base-governance-report.md) · [检索报告](knowledge-retrieval-report.md) |
| Personal Context Lite | 合成历史支持多日重复、时段、开始/暂停/完成记录、过期、冲突、纠正、拒绝和关闭。读取前后重查授权，输出证据与规则推断分开。 | [个人上下文报告](personal-context-lite-report.md) |
| Planner 和业务确认 | 独立 V2.3 候选保留严格 JSON 和原有三个分支。规则 Demo 通过原生产 parser、映射器以及本地 Workflow 的真实确认方法验证卡片和零预确认写入。 | [候选 Prompt](prompt-v2.3-candidate.md) · [契约提案](contract-change-proposal.md) |
| 唯一只读工具 | 实际回环 MCP 查询合成课程目录，带授权、单独确认、失败和空结果路径。现有云端 Planner 的模型节点没有核实可用绑定。华为云另有独立 MCP 服务节点。 | [MCP 接入报告](mcp-integration-report.md) |
| Eval | 复用现成 E35–E64，保留原文件。补入工具和评分字段，以及缺失的边界用例。按同一增量种子输出当前 V2.2.2 路径和本地 Demo 的观察。 | [评测种子](demo-v1-eval-seed.csv) · [实际结果](demo-v1-eval-results.csv) |

审核时对照 Provider 的固定 query 白名单。个人观察、通用知识、独立工具请求和输出分别留在本地展示层，没有混入 `userGoal` 或 `existingStepSummary`。生产 Planner、G0、M1/M2、接口统一、Task/Action 状态机、已发布 Runtime、未提交并行改动保持当前项目状态。只读查看了控制台的旧 `FA_TaskPlanner_v0_1` 编辑器，稳定 Runtime 版本信息沿用既有记录。 基线完整性（本地验收归档） · 工作树记录（本地验收归档） · 既有手机 Live 验收（本地验收归档）

## 演示场景与可观察结果

| 场景 | 观察 |
| --- | --- |
| A · 低负担启动 | 先生成 `AWAITING_CONFIRMATION`，Task、Action、outbox 均为零。模拟用户同意后，原 Workflow 生成包含权威 Step 引用的 FirstStepCard。设备回执模拟离线。 [未确认](evidence/scene-A.json) · [已确认](evidence/scene-A-confirmed.json) |
| B · 个人上下文与课程资源 | 显示三条合成晚间起步观察。提出只读工具选择时执行计数为零。显式许可后，回环服务实际执行一次，返回数据结构课程作业要求。用户确认后在内存生成卡片。 [工具确认前](evidence/scene-B.json) · [工具及卡片](evidence/scene-B-confirmed.json) |
| C · 尊重休息 | “好，先把待办放在一边。你可以歇一会儿，想说什么再说。”没有清单、卡片、工具调用或持久化。 [实际输出](evidence/scene-C.json) |

复现见 [演示指南](demo-v1-demo-guide.md)。各个命令是独立会话，便于演示不同许可状态。当前没有新手机界面，也没有实现点击卡片打开课程 App。

## 自动化和证据层

- 应用 Node 全量 270/270，冻结 Planner 和 V2.2.2 加既有真实输出回放合计 46/46。Demo 本地单元与 Skill 契约检查 43/43。既有本地 Demo 回放命令正常退出。 应用回归（本地验收归档） · 冻结回归（本地验收归档） · 本地与 Skill（本地验收归档） · 既有回放（本地验收归档）
- 手机 HAP assembleHap 成功，CompileArkTS 为 up-to-date，未产生需要在 App 运行的新产品代码。模拟器安装、真机、用户启动效果均为 NOT_RUN。 构建日志（本地验收归档）
- LOCAL 证据包括本机检索和实际回环 MCP 交互。合成任务数据标为 SYNTHETIC_CONTEXT，聚合与回复分流标为 RULE。回放模型和设备替身标为 REPLAY 或 MOCK。12 月 1 日手机路径有历史 REAL 证据，本轮 V2.3 没有新的真实云模型或设备证据。
- 增量评测共 39 条。Demo V1 本地候选 32 PASS、0 FAIL、7 NOT_RUN，V2.2.2 现有本地入口 2 PASS、8 FAIL、29 NOT_RUN。两个运行臂的差异涉及路由、话术、检索和工具，无法归因到 Prompt 单独改动。 [评测说明与未验项目](demo-v1-eval-report.md)

## 12 月 7 日交付复核

从交接恢复后，重新运行 A、B、C 的六种组合。A 在确认前只给草稿，确认后生成内存卡片。B 未许可时工具执行为零，许可后单次查询返回 `data-structures-assignment`，只有再确认步骤才新增内存 Action 和卡片。C 保持零任务、零卡片、零工具调用。交付件和报告中的本地链接均已检查，10 份受保护文件与两份预期修改的 Skill 文件均匹配交接哈希。增量评测重新运行，结果与 12 月 6 日一致。交付专项、Skill 与冻结回归合计 91/91。 [演示复核](evidence/delivery-smoke-2026-12-07.json) · 交付专项与冻结回归（本地验收归档）

应用全量回归重新通过 270/270，手机 HAP `assembleHap` 成功。ArkTS 编译任务沿用缓存。 应用复跑（本地验收归档） · HAP 构建复跑（本地验收归档）

## 平台待验

贵阳一区只读目录显示 1 项已导入的 FocusAnchor Skill、无可见 MCP 资产和 5 项已登记的平台知识库（01–05）。本轮未测试平台配额上限，也没有查询这些库的内容或修改绑定。V2.3 的真实生成质量、隔离 Workflow 新绑定及端侧展示仍需单独验收。若继续推进云端，项目负责人需一次确认隔离资产、受控可达地址、服务鉴权、可用配额或费用范围和可见调用回执。当前本地回环不暴露公网。正式发布保持待审批。 [平台知识库目录](https://console.huaweicloud.com/agentarts/?region=cn-southwest-2&locale=en-us#/home/knowledge-center/knowledge-base)
