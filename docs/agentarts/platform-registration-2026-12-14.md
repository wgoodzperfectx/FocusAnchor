# 平台登记与调试证据（2026-12-14 最终）

## 结果：平台单端跑通（E2）

| 项 | 结果 | 证据 |
|---|---|---|
| Skill 导入 | `focusanchor-intervention-policy`，Available，2026-12-13 23:34:31 | `deliverables/2026-12-14-platform-demo/screenshots/01-02` |
| Environment | `fa-intervention-demo-env`，Public network，2026-12-14 10:00:34 | `screenshots/03` |
| Agent | `fa-intervention-policy-demo`，Skills 1/50，2026-12-14 11:08:13 更新 | `screenshots/04、08、09` |
| 模型 | `deepseek-flash`（API key / Bearer，`https://api.deepseek.com`） | `screenshots/08` |
| Playground 调用 | **成功**：输入“写论文引言”（dataQuality=unknown）→ `decision: ASK`、`policyVersion: skill-v1` | `screenshots/05-playground-success-ask.png` |

## 过程问题与修复

- 早前 `providerdeepseek / model-5echschz` 调用报“模型调用异常 [连接/超时]”，平台提示 server busy；证据 `screenshots/06`。
- 新建 `deepseek-flash` provider（API key + Bearer + Public network）并切换 Agent 模型后调用成功。

## 已知缺口

- 成功输出的 `reasonCode` 是 `DATA_QUALITY_UNKNOWN`，**不在契约固定集合内**（契约：`DATA_UNKNOWN` / `NEEDS_CLARIFICATION`）；决策语义正确，但枚举一致性未达标，建议把 reasonCode 白名单写死在提示词并重跑。
- 目前只截到 1 条输入；6 条固定输入全覆盖仍未完成。
- 平台单端证据，不代表已接入手机、手表或生产 Channel C；Skill 不是训练模型。

## 交付包

`deliverables/2026-12-14-platform-demo/`：9 张截图 + 可重建配置（Agent/Skill/Environment/模型、System Prompt、6 条输入、重建步骤、Skill 包），不含任何密钥。
