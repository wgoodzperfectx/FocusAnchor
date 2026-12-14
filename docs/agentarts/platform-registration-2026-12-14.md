# 平台登记与调试证据（2026-12-14 更新）

## 已完成（E2 平台单端）

| 项 | 结果 | 证据 |
|---|---|---|
| Skill 导入 | `focusanchor-intervention-policy`，Available，2026-12-13 23:34:31 | `evidence/skill-detail-2026-12-13.png`、`evidence/skill-list-2026-12-13.png` |
| Environment | 创建 `fa-intervention-demo-env`（ID `4a67a747-edd7-4449-a52c-e56f6d5dd74`），Public network，2026-12-14 10:00:34 | `evidence/environment-created-2026-12-14.png` |
| Agent | 创建 `fa-intervention-policy-demo`（ID `6ff97bd0-a171-4673-a409-955329521acb`），2026-12-14 10:07:53 | — |
| Skill 挂载 | Agent 详情显示 **Skills 1/50**，挂载 `focusanchor-intervention-policy` | `evidence/agent-mounted-skill-2026-12-14.png` |
| 调试调用 | **失败**：模型连接/超时，平台提示 "The server is busy. Please try again later."，Execution stopped | `evidence/playground-model-timeout-2026-12-14.png` |

## 阻塞：模型提供方不可达

- 账号唯一的模型提供方：`providerdeepseek`，Base URL `https://api.deepseek.com`，Outbound Network = Public network，模型服务 `model-5echschz`。
- Agent 使用该模型；Playground 两次调用均在约 6–9 秒后报“模型调用异常 [连接/超时]”，随后 server busy。
- 模型代理 `model-proxy-deepseek` 的 Network Settings 为 `defaultgw`；加/不加代理都未成功。
- 这是**账号模型配置/出网**问题，不是 Skill 契约或 Agent 挂载问题。

## 未达成

- 未取得“Skill 实际按契约输出决策”的成功调用截图。
- 未产生可计量的 Token 消耗证据；失败调用是否计费未知。

## 下一步（需项目负责人处理）

1. 检查 `providerdeepseek` 的 API Key 是否有效，并在模型提供方详情页做连通性验证。
2. 或在同一区域配置一个可达的模型（如已订阅的 MaaS 模型），在 Agent 的 Model 中替换后重试。
3. 模型可用后，用 Playground 依次输入 `docs/agentarts/intervention-skill-debug-inputs.md` 的 6 条用例，截“Skill 详情 / Agent 挂载 / 调用结果”三张图。

## 边界

- Skill 是规则 + LLM 依据契约的代演，不是训练模型。
- 以上均为平台单端证据，不涉及手机、手表或生产 Channel C。
- 未修改现有 `FA_TaskPlanner` 工作流，未部署新工作流。
