# 模型提供方配置（不含密钥）

| 项 | 值 |
|---|---|
| Provider Name | `deepseek-flash` |
| Base URL | `https://api.deepseek.com` |
| Outbound Authentication | API key |
| Location / Parameter | Header / `Authorization` |
| Prefix | `Bearer` |
| Outbound Network | Public network |
| Model Service | `deepseek-flash` |
| API Protocol | Standard OpenAI |
| Model Type | Text chat/Image understanding |

API Key 不在本包中，保存在平台凭证里。重建时在控制台 `Models → Create Model Provider` 按上表填写，Key 由项目负责人输入。

前置问题：此前的 `providerdeepseek`（模型 `model-5echschz`）在 Playground 调用时报“模型调用异常 [连接/超时]”，截图见 `screenshots/06-playground-timeout-before-fix.png`。换成 `deepseek-flash` 后调用成功。
