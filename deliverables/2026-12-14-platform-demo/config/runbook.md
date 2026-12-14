# 重建步骤（平台单端）

1. **导入 Skill**：My Assets → Skill → 导入 `config/skill/focusanchor-intervention-policy-skill-v1.zip`，确认状态 Available。
2. **创建 Environment**：Managed Agents → Environment → Create Environment，Name `fa-intervention-demo-env`，Public network，其余默认。
3. **创建 Model Provider**：Models → Create Model Provider，按 `config/model-provider.md` 填写；Key 由负责人输入。
4. **创建 Agent**：Managed Agents → Agent → Create Agent → Custom Create，Name `fa-intervention-policy-demo`，Model 选 `deepseek-flash`，System Prompt 用 `config/system-prompt.md`，Skills 勾选 `focusanchor-intervention-policy`，Create。
5. **调试**：Agent → Playground，粘贴 `config/debug-inputs.md` 中的 6 条输入，检查输出五键 JSON 与 `policyVersion: skill-v1`。

注意：模型 Provider 的 API Key 必须由负责人在控制台输入，不得写入仓库或本包。
