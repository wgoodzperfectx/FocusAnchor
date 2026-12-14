# FocusAnchor 平台演示交付包（2026-12-14）

本包是初赛 Demo 的**平台单端（E2）**证据与可重建配置。它证明：介入策略 Skill 已登记到 AgentArts、挂载到单智能体、并完成过一次真实模型调用。

## 内容

```
screenshots/   9 张平台截图（Skill 列表/详情、环境、Agent 挂载、模型、成功调用、修复前超时）
config/        Agent/Skill/Environment/模型配置、System Prompt、6 条调试输入、重建步骤、Skill 包
```

## 已验证

| 项 | 结果 |
|---|---|
| Skill 导入 | `focusanchor-intervention-policy`，Available，2026-12-13 23:34:31 |
| Environment | `fa-intervention-demo-env`，Public network |
| Agent | `fa-intervention-policy-demo`，Skills 1/50 |
| 模型 | `deepseek-flash`（API key / Bearer） |
| Playground 调用 | **成功**：输入“写论文引言”（dataQuality=unknown）→ `decision: ASK`，`policyVersion: skill-v1` |

## 已知缺口（必须保留）

- 这次输出的 `reasonCode` 为 `DATA_QUALITY_UNKNOWN`，**不在契约固定集合内**（契约是 `DATA_UNKNOWN` / `NEEDS_CLARIFICATION`）。决策语义正确，但枚举未被严格遵循，建议把 reasonCode 白名单写死在提示词里并重跑。
- 只完成了 1 条输入的截图；6 条全覆盖仍未完成。
- 平台单端证据，不代表已接入手机、手表或生产 Channel C；本 Skill 不是训练模型。
- 早前 `providerdeepseek` 超时截图保留，用于说明修复前状态。

## 使用

- 对外材料优先用 `screenshots/02`、`04`、`05` 三张（Skill 详情、Agent 挂载、成功调用）。
- 重建按 `config/runbook.md`；密钥不在此包。
