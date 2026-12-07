# FocusAnchor Demo V1 本地 MCP 接入报告

2026-12-06 · `Huang-A/pig-master` · `codex/workflow-v21` · 基点 `8bd265b`

结论为 **本地 MCP 查询 PASS / E1，AgentArts 云端绑定与调用 BLOCKED**。本地执行使用真实回环 HTTP 和 MCP JSON-RPC，课程目录与评价材料为合成样例。

## AgentArts 支持与项目现状

| 对象 | 查证结果 |
| --- | --- |
| 搜索 MCP 模板示例 | 从资产广场选择预置服务，在「我的资产」调试后，示例把工具绑定到**单智能体**。后端要求决定是否配置鉴权。示例使用 Bing，当前课程查询采用本地目录。[华为云搜索模板示例](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0317.html) |
| ModelScope MCP 示例 | 自定义服务可从「我的资产 → MCP → 创建 MCP → 空白创建」接入并调试。示例说明如何选用 Streamable HTTP，后续演示在单智能体中调用网页抓取工具。[华为云 ModelScope 示例](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0318.html) |
| AgentArts 工作流能力 | 平台文档支持独立的「MCP 服务」工具节点。该节点选取已配置的服务与工具，从上游变量或固定值映射输入，并向下游传递结果。编排可以把它放在明确授权分支下，并配置错误分支。[在工作流中使用 MCP](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0139.html) · [MCP 服务节点](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0073.html) |
| 当前控制台工作流 | 只读复核的 `FA_TaskPlanner_v0_1` 画布显示 Start → Foundation Model → End。Foundation Model 配置显示 `openPangu-2.0-Pro`、输入输出、提示词和异常设置，检查面板中未见 MCP、知识库或工具选择器，系统提示词明确要求不调用工具。 |
| 既有 Stable 版本 | `FA_TaskPlanner_v0_1_1` 的归档版本 `v20261121211819` 同样记录三个节点，归档配置未显示 MCP 或知识库节点。 |
| 当前区域安装清单 | 贵阳一区 My Assets → MCP 返回空目录，未发现可直接复用的 MCP。该清单只说明当前可见区域与账号视图，未验证其他环境。 [平台资产页](https://console.huaweicloud.com/agentarts/?region=cn-southwest-2&locale=en-us#/home/agent-center/library-home?tabId=mcp) |

本轮云端接入 **BLOCKED**。目标运行版本仍需核实 MCP 资产和独立节点的绑定情况。创建资产或变更绑定需要项目负责人授权，以及一个云端运行时可访问的受控服务地址。此服务仅在开发机 `127.0.0.1` 监听，云端进程无法通过该地址访问开发机。本轮授权限于本地与只读核查，云端资产创建、鉴权变更、发布、调用及相关费用操作均未发生。[华为云 MCP 连通性说明](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0323.html)

如果后续获得云端接入授权，验收对象是目标版本的资产可达性、MCP 服务节点工具与参数的绑定，以及放行、拒绝和异常分支的运行回执。应使用真实节点回执与服务端计数核对结果。

## 本地接口与门控

- [local-mcp.mjs](local-mcp.mjs) 启动回环 MCP Streamable HTTP 服务，采用 `2025-06-18` 协议、无会话 JSON 响应。支持初始化、工具发现和工具调用，公开的工具只有 `lookup_course_resources`。可查询 `demo-calculus`、`demo-data-structures` 和 `eval23-rubric`，输入参数仅接受符合格式的 `courseId`，查询范围是进程内白名单。服务不读取文件、不访问外部网络、不修改任务或课程数据。[MCP 传输规范](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) · [MCP 工具规范](https://modelcontextprotocol.io/specification/2025-06-18/server/tools)
- 本地编排器根据当前操作的显式许可给 `lookup({ courseId, authorized })` 传入真实布尔值，客户端只在 `authorized === true` 时发送请求。服务端还检查本次启动随机生成的进程间令牌、Host 与 Origin。令牌仅交给同进程客户端，审计只保存内存计数。
- 一次查询使用一个截止时间，默认 1000 ms，最多 5000 ms，包含初始化和工具响应读取。客户端不跟随重定向或自动重试，请求和响应各限 8192 字节。成功与空结果标记 `LOCAL_MCP_SYNTHETIC`，拒绝、不可用、超时和失败返回空资源数组及独立状态。
- `client.audit()` 的 `toolCallsDispatched` 统计发送尝试，`server.audit()` 的 `toolCallsReceived` 与 `toolCallsExecuted` 分别统计服务端收到的工具请求与通过参数校验后实际执行的查询。HTTP 拒绝和空结果单独计数。

## 本地验证

环境为 Windows、Node.js v24.13.0。复现命令在仓库根目录执行。

```powershell
node --check docs/demo-v1/local-mcp.mjs
node --check docs/demo-v1/local-mcp.test.mjs
node --test docs/demo-v1/local-mcp.test.mjs
```

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| Node.js 语法校验 | PASS | 实现及测试文件均通过 `node --check`。 |
| 本地自动化 | PASS / E1 | 11/11 通过。脱敏 TAP 记录（本地验收归档） |
| 既有 Node.js 回归 | PASS / E1 | `node --test tests/*.test.mjs`，270/270 通过。既有 Node.js 回归记录（本地验收归档） |
| 工具发现与放行 | PASS / E1 | 工具列表只有 1 个只读工具。授权查询发出 1 次 `tools/call`，服务端收到 1 次并执行 1 次。 |
| 拒绝、缺失及类型错误的授权 | PASS / E1 | 本地请求、工具发送、执行计数均为 0。缺失令牌或 Origin 不符时，原始 HTTP 请求分别得到 401、403，未进入工具执行。 |
| 异常 | PASS / E1 | 验证空课程、非法参数、未知工具、连接拒绝、无响应超时及 HTTP 500。查询失败返回独立状态和空数组。 |
| HarmonyOS 编译、模拟器和真机 | NOT_RUN | 此目录交付为本地 Node.js 服务、测试和报告。 |
| AgentArts 云端 MCP 试运行 | BLOCKED | 本次只读查看了当前画布。云端服务可达性、资产安装、节点绑定及云端调用回执待验证。 |
