# 平台登记与调试证据（2026-12-14 最终）

## 结果：平台单端跑通（E2）

| 项 | 结果 | 证据 |
|---|---|---|
| Skill 导入 | `focusanchor-intervention-policy`，Available，2026-12-13 23:34:31 | 交付包 screenshots/01-02 |
| Environment | `fa-intervention-demo-env`，Public network | screenshots/03 |
| Agent | `fa-intervention-policy-demo`，Skills 1/50，模型 `deepseek-flash` | screenshots/04、08、09 |
| 用例 A | 重复起步 → `INTERVENE / REPEATED_START_PATTERN` | screenshots/10 |
| 用例 B | 勿扰 → `ABSTAIN / QUIET_HOURS` | screenshots/11 |
| 用例 C | 缺数据 → `ASK / NEEDS_CLARIFICATION` | screenshots/12 |

三条 `reasonCode` 均在契约白名单内，`candidateAction` 仅在 INTERVENE 时非空。

## 本轮修复

初版 Skill 把“候选”隐式限定为已有 `resumableAction`，导致“3 次重复起步 + 数据良好 + 预算充足”被错误判为 ABSTAIN。已改为四种候选来源，并加入“必须优先 INTERVENE”的优先级约束；同时把 reasonCode 白名单写死。Agent System Prompt 于 2026-12-14 11:20 保存为新版本。

## 边界

- 平台 Skill 资产仍为 2026-12-13 导入版；收紧规则在 Agent Prompt 与更新版 Skill 包（`config/skill/`）中，资产替换待下次导入。
- 覆盖 3 条关键用例，不是 6 条全覆盖。
- 平台单端证据，不代表手机、手表或生产 Channel C；Skill 不是训练模型。
