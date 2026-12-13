# 介入策略 Skill：平台注册与截图（2026-12-13）

分支 `codex/dsh-1213-skill-mcp`，基于发布候选 `bc92471`。目标是用一个**可检查的 Skill** 在初赛 Demo 中代演 M1 上下文感知与 M2 介入判断；不新增模型、不改变共享契约、不部署生产工作流。

## 1. 交付物

| 文件 | 作用 |
|---|---|
| [skills/focusanchor-intervention-policy/SKILL.md](../../skills/focusanchor-intervention-policy/SKILL.md) | 平台导入的行为契约 |
| [references/decision-contract.md](../../skills/focusanchor-intervention-policy/references/decision-contract.md) | 输入 ContextFeatures、输出 InterventionDecision、reasonCode 与优先级 |
| [fixtures/decisions.jsonl](../../skills/focusanchor-intervention-policy/fixtures/decisions.jsonl) | 6 条固定输入与期望决策，可直接用于平台 Debug |
| [tests/decisions.test.mjs](../../skills/focusanchor-intervention-policy/tests/decisions.test.mjs) | 本地契约一致性检查（4/4 通过） |

## 2. 平台注册（需项目负责人登录控制台）

1. 将 `skills/focusanchor-intervention-policy/` 打包为 zip（仅 `SKILL.md`、`references/`、`fixtures/`）。
2. AgentArts 控制台 → My Assets → Skill → 现有 `focusanchor-agent-workflow` 条目（`152a6673-`）→ 导入新版本；保留旧版本用于回滚。
3. 新建**单智能体** `FA_InterventionPolicy_Demo`，挂载新版本 Skill；系统提示要求"只输出契约中的五键 JSON"。
4. 在 Debug 中依次输入 `fixtures/decisions.jsonl` 的 6 条 `input`，核对返回的 `decision` 与 `reasonCode`。
5. 截图三张：
   - Skill 详情页（新版本号与导入时间）；
   - 单智能体编排页（Skill 已挂载）；
   - Debug 历史（至少包含 1 条 `INTERVENE` 与 1 条 `ABSTAIN`）。

## 3. 期望结果

| 场景 | 期望 |
|---|---|
| 连续多日晚间同类起步 | `INTERVENE / REPEATED_START_PATTERN` |
| 夜间勿扰 | `ABSTAIN / QUIET_HOURS` |
| 今日预算为 0 | `ABSTAIN / FREQUENCY_BUDGET_EXHAUSTED` |
| 上下文未知 | `ASK / NEEDS_CLARIFICATION` |
| 用户明确休息 | `ABSTAIN / USER_EXPLICIT_REST` |
| 临近截止且有可续接 Action | `INTERVENE / DEADLINE_APPROACHING` |

## 4. 证据等级与边界

- **本 Skill 不能替代 M1/M2 本体**：它只承载 M2 的决策契约，并消费调用方给出的 M1 特征摘要；不采集上下文、不接入手机 Channel C、不替代 G0。
- 平台 Debug 截图属于 **E2 单端**：证明该 Skill 在平台上可运行，不证明已接入手机、手表或生产 Channel C。
- 本 Skill 是**规则 + LLM 代演**，不是训练好的 M1/M2。WESAD 内部结果、NURSE 外部泛化 FAIL、M2 通知点击 proxy 的结论不因此改变。
- 知识依据使用 V2.0 的 24 条活动索引与 13 条可检索范围；不声称检索了未绑定的平台知识库。
- `ABSTAIN`、`DEFER` 是合法结果，不得在材料中写成失败或"模型无能"。

## 5. 不使用现有规划工作流的理由

`FA_TaskPlanner_v0_1` 的输出契约固定为 8 个键 `resultType/sourceEventId/correlationId/title/userGoal/steps/question/errorCode`，与介入决策的五键契约不同。把决策塞进同一工作流会同时破坏现有本地解析器和演示链路，因此单独建单智能体。
