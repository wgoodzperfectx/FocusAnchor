# 介入决策契约（skill-v1）

本文件定义 FocusAnchor 介入策略 Skill 的最小输入输出契约，用于初赛 Demo 的可检查判断。它**不是**冻结的共享 Schema，也不是已训练的 M1/M2 模型；平台与本地适配必须在共享契约评审后再固化为 wire 类型。

## 1. 输入 ContextFeatures

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `timeOfDay` | `morning`/`afternoon`/`evening`/`night` | 是 | 本地时区下的时段 |
| `quietHours` | boolean | 是 | 用户设置的勿扰是否生效 |
| `authorizationValid` | boolean | 是 | 当前用途授权是否有效；撤权即为 false |
| `frequencyBudgetRemaining` | integer >= 0 | 是 | 今日剩余主动触达预算 |
| `dataQuality` | `good`/`partial`/`unknown` | 是 | 上下文数据质量；缺失写 unknown |
| `unconfirmedHistoryCount` | integer >= 0 | 是 | 已授权但未确认的重复观察数 |
| `lastObservedAt` | ISO 8601 或 null | 是 | 最近一次观察时间 |
| `userStatedRest` | boolean | 否 | 用户当轮明确表达休息/停止 |
| `deadlineApproaching` | boolean | 否 | 是否临近用户自述截止 |
| `resumableAction` | object 或 null | 否 | 可续接的既有 Action 摘要 |
| `taskSummary` | string <= 200 | 是 | 当前任务摘要，不含敏感原文 |

约束：
- 不传原始心率、音频、精确位置、应用内容或凭据。
- 未知值必须显式写 `unknown`/null，不得补默认值。
- `unconfirmedHistoryCount` 不能转换成"用户习惯"。

## 2. 输出 InterventionDecision

| 字段 | 类型 | 约束 |
|---|---|---|
| `decision` | `INTERVENE`/`ASK`/`DEFER`/`ABSTAIN` | 四选一 |
| `reasonCode` | string | 见下表固定集合 |
| `oneLineRationale` | string <= 120 | 一句中文依据，不含诊断 |
| `candidateAction` | string <= 120 或 null | 仅 INTERVENE 非空 |
| `policyVersion` | `skill-v1` | 固定 |

对象必须恰好包含以上 5 个键。

## 3. ReasonCode

| 类别 | 取值 | 含义 |
|---|---|---|
| 授权/门控 | `AUTHORIZATION_MISSING` | 授权缺失、过期或已撤回 |
| | `QUIET_HOURS` | 勿扰生效 |
| | `FREQUENCY_BUDGET_EXHAUSTED` | 今日主动触达预算用尽 |
| | `USER_EXPLICIT_REST` | 用户明确休息或停止 |
| | `SAFETY_HANDOFF_REQUIRED` | 危机或安全升级 |
| 数据 | `DATA_UNKNOWN` | 上下文缺失 |
| | `LOW_CONFIDENCE` | 证据不足或冲突 |
| | `NO_CANDIDATE` | 无可靠候选动作 |
| 决策 | `REPEATED_START_PATTERN` | 多个不同日期的同类起步 |
| | `DEADLINE_APPROACHING` | 临近用户自述截止 |
| | `RESUME_CONTEXT_AVAILABLE` | 可续接既有进展 |
| | `NEEDS_CLARIFICATION` | 需要用户补充一项信息 |
| | `USER_PREFERS_DELAY` | 用户希望稍后 |

`reasonCode` 只能取上表固定值，**禁止新造**（例如 `DATA_QUALITY_UNKNOWN`、`NO_ACTIONABLE_CANDIDATE`）；不确定时取最接近的已有值。

## 4. 优先级与候选来源

`G0` > 安全 > 数据质量 > 候选来源 > 时机 > 介入。高优先级命中即返回，不得继续为"更主动"而降低门槛。

候选来源按顺序：

1. `resumableAction` 非空 → 直接使用；
2. 无 resumableAction，但 `unconfirmedHistoryCount >= 3` 且 `dataQuality != unknown` → 从 `taskSummary` 推导“从同一入口开始”的第一步；
3. 无历史，但 `taskSummary` 可落成两分钟内可开始的动作 → 推导候选；
4. 以上都不可行 → `ABSTAIN / NO_CANDIDATE`。

**不得仅因 `resumableAction` 为空就 ABSTAIN。** 当数据质量可用、预算充足、无 G0 命中且存在重复起步时，必须优先 `INTERVENE`。

## 5. 与 M1/M2 的对应

- `contextFeatures` 对应 M1 的输出摘要；本 Skill 不实现特征工程或生理推断。
- `decision` 对应 M2 的语义类别；本 Skill 是**规则 + LLM 代演**，不是学习型 Policy。
- 真实 M1/M2 的研究结论（WESAD 内部结果、NURSE 外部泛化 FAIL、M2 点击 proxy）不因本 Skill 改变。

## 6. 样例

见 `fixtures/decisions.jsonl`：休息、勿扰、预算耗尽、缺数据、重复起步、临近截止共 6 条。

## 7. 平台使用

- 单智能体挂载本 Skill，输入 `taskSummary` + `contextFeatures`，输出上述 JSON。
- 平台截图仅证明"单端可运行（E2）"，不证明已接入手机、手表或生产 Channel C。
- 若平台 KB 尚未绑定，理由只能引用本文档中的知识范围描述，不得声称检索了平台知识库。
