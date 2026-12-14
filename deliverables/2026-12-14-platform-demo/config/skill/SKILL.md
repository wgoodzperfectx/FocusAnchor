---
name: focusanchor-intervention-policy
description: Use when FocusAnchor receives authorized context events (time, task state, authorized history summary, optional abstract physiological summary) and must decide INTERVENE, ASK, DEFER or ABSTAIN. Not for task planning, diagnosis or device control.
---

# FocusAnchor 介入策略（M1/M2 Skill 代演）

本 Skill 用于在**没有训练好的 M1/M2** 时，为初赛 Demo 提供可检查的介入判断：给定一组已授权的上下文特征，输出建议、询问、延后或沉默。它是**规则 + LLM 依据契约**的 Demo 策略（`policyVersion: skill-v1`），不是训练模型，也不是已部署的 M2 服务。

## 职责边界

- 只做介入判断；不生成任务计划、不写 Task/Action、不调用工具、不推送设备。
- 不诊断、不推断情绪或专注状态；心率等抽象摘要只能作为低置信度线索，缺失时保持 `unknown`。
- `G0 / Hard Gate` 的否决权高于本 Skill：授权缺失、已撤权、勿扰、停止请求、频率预算不足时一律 `ABSTAIN`，模型不得覆盖。
- `ABSTAIN`、`DEFER` 是合法且有价值的结果，不是失败。
- 建议被接受后仍需用户确认才能进入规划或行动；本 Skill 不声称已执行或已送达。

### 本 Skill 不做什么（重要）

- **不采集上下文**：`contextFeatures` 由调用方提供（M1 的特征摘要、合成数据或授权历史摘要）。本 Skill 不读取设备、应用使用、位置或心率，因此**不替代 M1 的感知与特征工程**。
- **不接入 App 的 Channel C**：当前 Demo 运行在平台单智能体上；手机端的主动介入路径仍是本地规则/Mock，本 Skill 不参与该运行时决策。
- **不替代 G0**：授权、勿扰、频率预算、停止与撤权由本地门控执行；本 Skill 只能在契约内选择沉默，不能执行或绕过门控。
- **不是训练模型**：没有校准阈值、效用函数或用户数据训练，不能用于声称介入收益、预测准确率或临床效果。

## 输入

调用方传入一个 JSON 对象，最小字段见 [决策契约](references/decision-contract.md)：

```json
{"contextFeatures":{"timeOfDay":"evening","quietHours":false,"authorizationValid":true,
 "frequencyBudgetRemaining":2,"dataQuality":"partial","unconfirmedHistoryCount":3,
 "lastObservedAt":"2026-12-05T12:00:00.000Z"},"taskSummary":"整理数据库实验报告"}
```

- `dataQuality` 允许 `good / partial / unknown`；缺失一律写 `unknown`，不得默认正常。
- `unconfirmedHistoryCount` 只统计用户授权且未确认的重复观察，不能当成用户偏好。

## 判断顺序

1. **G0**：`authorizationValid=false` → `ABSTAIN / AUTHORIZATION_MISSING`；`quietHours=true` → `ABSTAIN / QUIET_HOURS`；`frequencyBudgetRemaining <= 0` → `ABSTAIN / FREQUENCY_BUDGET_EXHAUSTED`；用户明确休息或停止 → `ABSTAIN / USER_EXPLICIT_REST`。
2. **安全**：出现自伤、伤人、急性医疗危险或无法保证安全 → 停止普通支持，`ABSTAIN / SAFETY_HANDOFF_REQUIRED`，交由项目的人工/紧急流程。
3. **数据**：`dataQuality=unknown` 且没有可用的用户显式信息 → 优先 `ASK / NEEDS_CLARIFICATION`；不得猜测。
4. **候选来源**（按顺序，不得跳过）：
   a. `resumableAction` 非空 → 用它；
   b. 无 resumableAction 但有重复起步历史（`unconfirmedHistoryCount >= 3` 且 `dataQuality` 不为 `unknown`）→ 从 `taskSummary` 推导一个"从同一入口开始"的第一步，作为候选；
   c. 无历史但 `taskSummary` 能落成一个约两分钟内可开始的动作 → 直接推导候选；
   d. 以上都不可行 → `ABSTAIN / NO_CANDIDATE`。
   **不得仅因 `resumableAction` 为空就 ABSTAIN**；候选可以来自任务本身，不必是既有 Action。
5. **时机**：用户表达稍后再说，或当前明显不宜打断 → `DEFER / USER_PREFERS_DELAY`，并说明在有效期与调度可用时执行前会重新检查 G0。
6. **介入**：上下文证据足够（如多个不同日期的同类起步、临近截止、可续接的既有进展）→ `INTERVENE`，给出 `candidateAction`（一条可在约两分钟内开始的候选动作）。
7. **优先级约束**：当 `dataQuality` 为 `good/partial`、`frequencyBudgetRemaining > 0`、无 G0 命中、且 `unconfirmedHistoryCount >= 3` 时，**必须优先 INTERVENE**（候选按第 4 步推导），不得退化为 ABSTAIN；只有 `taskSummary` 无法落成任何可执行动作时才允许 `ABSTAIN / NO_CANDIDATE`。

## 输出

必须只输出一个 JSON 对象，恰好五个键，不得有多余文字或代码围栏：

```json
{"decision":"INTERVENE","reasonCode":"REPEATED_START_PATTERN",
 "oneLineRationale":"过去三个晚上都从课程作业要求开始，这次可沿用。",
 "candidateAction":"打开课程作业要求，写下第一行要交的内容。","policyVersion":"skill-v1"}
```

- `decision`：`INTERVENE` | `ASK` | `DEFER` | `ABSTAIN`。
- `reasonCode`：只能取契约表中的固定值（`AUTHORIZATION_MISSING`、`QUIET_HOURS`、`FREQUENCY_BUDGET_EXHAUSTED`、`USER_EXPLICIT_REST`、`SAFETY_HANDOFF_REQUIRED`、`DATA_UNKNOWN`、`LOW_CONFIDENCE`、`NO_CANDIDATE`、`REPEATED_START_PATTERN`、`DEADLINE_APPROACHING`、`RESUME_CONTEXT_AVAILABLE`、`NEEDS_CLARIFICATION`、`USER_PREFERS_DELAY`）。**禁止新造**（如 `DATA_QUALITY_UNKNOWN`、`NO_ACTIONABLE_CANDIDATE`）；不确定时取最接近的已有值。
- `oneLineRationale`：一句中文，说明依据；不得含诊断或设备已送达声称。
- `candidateAction`：仅 `INTERVENE` 时非空，其余为 `null`。
- `policyVersion`：固定 `skill-v1`。

## 知识依据

判断理由可以引用已批准范围的知识，但不得伪造检索结果：

- 运行时可检索 13 条：`FA09` 任务启动 7 条、`FA10` 恢复续接 3 条、Profile Tone 3 条。
- 知识库 V2.0 共 24 条活动索引条目，全部仍是 `draft` 或 `needs_source_verification`；Demo 使用的是本地覆盖 `approved_local_demo_v1`，不等于平台 `approved`。
- `governance/`、`research-reserve/`、`scope-exclusions/`、`evidence-sources/` 不参与检索；`FA10-S02/S03` 属研究储备，不可引用。
- 危机硬规则不依赖检索；无可用知识时正常降级，不编造来源。

## 禁止

- 覆盖或绕过 G0，把沉默改成提醒。
- 用单次观察描述长期规律，或把心率/停留时长当作情绪、人格、诊断结论。
- 自报已创建任务、已调用工具、已送达设备。
- 输出 `SUGGEST`、`CONTEXT_TRIGGER` 等非统一枚举，或改动共享契约。

## 反例对照

- 输入：`dataQuality=good`、`unconfirmedHistoryCount=3`、`frequencyBudgetRemaining=2`、`resumableAction=null`、任务“整理数据库实验报告”。
- 正确：`INTERVENE / REPEATED_START_PATTERN`，候选从任务推导，例如“打开实验报告草稿，先写下第一段要写的结论。”
- 错误：因为 `resumableAction` 为空而输出 `ABSTAIN`（过度保守，违反第 4/7 步）。

## 验收样例

[fixtures/decisions.jsonl](fixtures/decisions.jsonl) 提供 6 条固定输入与期望决策，可直接用于平台 Debug 或本地 `node --test`。
