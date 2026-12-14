# 本地 MCP 调用证据（2026-12-14）

## 检索结论

仓库与竞赛资料中**没有**本地 MCP 调用截图：`docs/demo-v1/evidence/` 只有 JSON/TAP 文本，`mcp-integration-report.md` 也没有配图。本目录为本次补拍。

## 运行环境与命令

- 目录：仓库根 `Huang-A/pig-master` 对应源码（本工作区同步版本）
- Node.js v24.13.0
- 命令与真实输出原文见 `raw/`

```powershell
node docs/demo-v1/run-demo.mjs B
node docs/demo-v1/run-demo.mjs B --permit-tool
node --test docs/demo-v1/local-mcp.test.mjs
```

## 结果

| 截图 | 场景 | 关键结果 |
|---|---|---|
| `screenshots/01-no-permission-0-tool-calls.png` | 未授权 | `toolCallsExecuted: 0`，只给出确认请求 |
| `screenshots/02-permit-tool-1-execution.png` | 授权后 | `requestsReceived: 3`、`toolCallsExecuted: 1`，返回合成课程资源，`AWAITING_CONFIRMATION` |
| `screenshots/03-local-mcp-tests-11-pass.png` | 自动化 | `11/11 pass` |

## 说明

- 本地 MCP 是 **Node CLI**，没有可截图的 App 界面；三张图由**真实终端输出**渲染生成（原文在 `raw/`，可逐字对照），不是手绘或伪造数据。
- `requestsReceived=3` 是 HTTP 层（初始化/发现/调用），`toolCallsExecuted=1` 才是实际执行的工具查询；两者不可混为一谈。
- 服务只监听 `127.0.0.1`，数据为 `LOCAL_MCP_SYNTHETIC`；**云端绑定 Not Validated**，不能声称已接入 AgentArts MCP。
- 证据等级：本地 E1；不代表真机、云端或生产链路。
