# FocusAnchor 平台演示交付包（2026-12-14 更新）

本包是初赛 Demo 的**平台单端（E2）**证据与可重建配置。

## 内容

```
screenshots/  14 张（Skill 列表/详情、环境、Agent 挂载、模型、修复前超时、3 条决策结果、修复前错误 ABSTAIN、契约期望样例）
config/       Agent/Skill/Environment/模型配置、System Prompt、7 条调试输入、重建步骤、Skill 包
```

## 已验证（2026-12-14）

| 用例 | 输入要点 | 输出 |
|---|---|---|
| A 重复起步 | evening / good / 3 次历史 / 无 resumableAction | `INTERVENE / REPEATED_START_PATTERN`，候选从任务推导 |
| B 勿扰 | night / quietHours=true | `ABSTAIN / QUIET_HOURS`，candidateAction=null |
| C 缺数据 | dataQuality=unknown | `ASK / NEEDS_CLARIFICATION` |

三条的 `reasonCode` 均在契约白名单内。截图：`screenshots/10-12`；修复前错误输出见 `screenshots/13`，契约期望样例见 `screenshots/14`。

## 关键修复

原 Skill 把“候选”隐式限定为已有 `resumableAction`，导致 A 场景错误地 ABSTAIN。已改为四种候选来源（resumableAction → 重复历史推导 → 任务推导 → 放弃），并在 Agent System Prompt 中加入“必须优先 INTERVENE”的约束与 reasonCode 白名单。

## 已知边界

- 平台 Skill 资产仍是 2026-12-13 23:34 导入版；本轮收紧规则写进了 **Agent System Prompt**，更新版 Skill 包在 `config/skill/`，下次可在控制台导入替换。
- 覆盖 3 条关键用例，不是 6 条全覆盖；其余 4 条见 `config/debug-inputs.md`。
- 平台单端证据，不代表已接入手机、手表或生产 Channel C；Skill 不是训练模型。
- 本轮约 5 次真实调用；平台每次显示 Input 约 5 万 Tokens（含 Skill 与系统提示），精确费用以账单为准。
