# FocusAnchor 系统运行说明

**版本**：2026-12-15 · 适用分支 `codex/dsh-1213-skill-mcp`（PR #3，未合并 main）；基线 `codex/release-candidate-20261207`
**仓库**：https://github.com/wgoodzperfectx/FocusAnchor
**定位**：面向日常行动启动与任务恢复的 HarmonyOS 手机 / 手表原型；AgentArts 提供任务规划与介入策略 Skill，本地后端控制调用边界，Mock / Replay / Live 三种模式显式区分。

> 本文只写**实际验证过**的步骤。证据等级：E1 = 本地自动化，E2 = 平台单端 / 模拟器；未验证项在文末单列。
> 文中命令与配置文件路径除特别说明外均相对**仓库根目录**；图片相对本文所在目录。

---

## 1. 系统组成

![系统架构](images/01-architecture.png){width=100%}

| 组件 | 位置 | 作用 |
|---|---|---|
| 手机 App | `entry/`（HarmonyOS） | Home / Task / Focus、主动求助、确认后持久化 Task/Action、后端 Demo 页 |
| 手表 App | `wear/`（HarmonyOS） | 闪念记录、当前一步、完成/换一步/暂停；独立 Mock 接收器 |
| 本地后端 | `scripts/focusanchor-demo-server.mjs` | 仅监听 127.0.0.1:8765；Mock / Replay / Live；配对令牌；预算控制 |
| AgentArts 工作流 | 平台 `FA_TaskPlanner_v0_1` | Start → Foundation Model → End，生成 STEP / CLARIFY / ERROR 候选计划 |
| 介入策略 Skill | 平台 `focusanchor-intervention-policy` + 单智能体 `fa-intervention-policy-demo` | 按上下文输出 INTERVENE / ASK / DEFER / ABSTAIN（M1/M2 的规则+LLM 代演） |
| Local MCP | `docs/demo-v1/local-mcp.mjs` | 回环 HTTP + MCP JSON-RPC 只读课程查询（合成数据） |
| 建模研究 | `research/` | M1/M2 离线结果；外部泛化未通过，不进入生产主动介入 |

**两种通道**：Channel U（用户主动请求）经本地安全校验后直接规划；Channel C（授权情境事件）必须先过 G0 硬门控，再交给 M1/M2（当前为研究 / Mock）。

**三种运行模式**

| 模式 | 是否联网 | 用途 |
|---|---|---|
| Mock | 否 | 手机本地规则，零配置演示 |
| Replay | 仅本机 | 本机 HTTP + 历史响应结构回放 |
| Live | 是（AgentArts Runtime） | 真实模型生成，需受控凭据与预算授权 |

---

## 2. 环境准备

| 依赖 | 版本 / 说明 | 本文验证 |
|---|---|---|
| Windows | 10 / 11 | 已验证（Windows，PowerShell） |
| Node.js | **24.x**（直接运行仓库内 `.ts` 导入，无需编译） | v24.13.0 |
| Python | 3.x（仅手表素材测试） | 3.14.2（本轮未重跑该测试） |
| Git | 2.52 | 已验证 |
| DevEco Studio | 26 + OpenHarmony SDK + 模拟器（如 Pura 90 Pro） | 历史构建验证；本轮未重建 HAP |
| HDC | 随 SDK 提供，用于安装与端口桥 | 已验证 |
| Chrome | 仅用于登录华为云控制台 | 已验证 |

> 本地 CLI 与本地 MCP **不需要 npm install**（仓库无 package.json）；不需要数据库。

---

## 3. 获取代码

```powershell
git clone https://github.com/wgoodzperfectx/FocusAnchor.git
cd FocusAnchor
git checkout codex/dsh-1213-skill-mcp
```

| 分支 | 内容 |
|---|---|
| `main` | 初始快照 |
| `codex/release-candidate-20261207` | 发布候选（PR #2 草稿，未合并） |
| `codex/demo-v1-local-20261207` | Demo V1（A/B/C 本地演示） |
| `codex/dsh-1213-skill-mcp` | 本说明对应的分支：介入策略 Skill、Live 预算/超时修复、证据包（PR #3 草稿） |

> 国内网络可在命令级别用代理，不必改全局 Git 配置；GitHub 凭据保存在本机凭证管理器，不要写进仓库。

---

## 4. 安装与部署步骤

### 4.1 本地 CLI（零安装）

```powershell
# 全部 Node 回归（本轮 292/292）
node --test tests/*.test.mjs

# 含 Demo V1 的完整回归（README 命令）
node --test --test-timeout=90000 tests/*.test.mjs docs/demo-v1/*.test.mjs

# 手表素材检查（Python）
python tests/test_wear_v33_assets.py
```

### 4.2 构建并安装手机 App

1. DevEco Studio 26 打开仓库根目录，等待 Sync 完成。
2. 选择 `entry` 模块 → **Build → Build Hap(s)/APP(s) → Build Hap(s)**。
3. 安装到模拟器 / 真机：

```powershell
& '<SDK>\toolchains\hdc.exe' list targets
& '<SDK>\toolchains\hdc.exe' install -r <你的 entry-default-signed.hap>
& '<SDK>\toolchains\hdc.exe' shell aa start -b com.focusanchor.focuxanchor -a EntryAbility
```

- 手表模块用同样方式构建 `wear` 并安装。
- 历史验证：entry 33 / wear 34 个构建任务成功（**未签名**）；签名身份与上架 NOT_VERIFIED。
- **注意**：本轮只改了源码（App 读取超时 25s→90s），**没有重新构建 HAP**；模拟器上若仍是旧包，Live 调用在 25 秒处就会超时。

### 4.3 启动本地后端

**Replay / Mock（不产生云调用）**

```powershell
node scripts/focusanchor-demo-server.mjs
# 输出示例：
# FocusAnchor Demo: http://127.0.0.1:8765
# Pairing token: <64 位十六进制，每次启动变化>
# Live budget: disabled
```

**Live（需要受控凭据与费用授权）**

```powershell
# 1) 零网络预检（不花 Token）
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -Preflight -RuntimeProfile v222

# 2) 首次保存 Runtime 入站 Key（隐藏输入，写入当前用户 DPAPI；不是手机配对令牌）
powershell -NoProfile -File scripts/store-agentarts-runtime-inbound-key.ps1 -RuntimeProfile v222

# 3) 启动 Live，显式预算（示例 3 次；失败不自动重试，重启进程才重置）
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -LiveBudget 3 -RuntimeProfile v222
```

- 预算参数：`-LiveBudget 0..10`；`-AllowLiveOnce` 等价 1 次；`-Preflight` 与 Live 互斥。
- 每次受理 live 请求即扣 1 次，**失败不退回**。
- `/health` 返回当前模式与剩余预算：

```powershell
(Invoke-WebRequest http://127.0.0.1:8765/health -UseBasicParsing).Content
# {"status":"READY","schemaVersion":"2.1.0","liveRemaining":3,"modes":["mock","replay","live"]}
```

### 4.4 手机访问本机后端（端口桥）

```powershell
& '<SDK>\toolchains\hdc.exe' list targets                    # 本环境为 127.0.0.1:5555，以实际为准
& '<SDK>\toolchains\hdc.exe' -t <实际序列号> rport tcp:8765 tcp:8765
```

### 4.5 AgentArts 平台部署（仅平台演示需要）

1. 登录华为云控制台，区域选 **CN Southwest-Guiyang1 / cn-southwest-2**，进入 AgentArts。
2. **导入 Skill**：My Assets → Skill → 导入 `deliverables/2026-12-14-platform-demo/config/skill/focusanchor-intervention-policy-skill-v2.zip`。
3. **创建 Environment**：Managed Agents → Environment → Create Environment，Name `fa-intervention-demo-env`，Public network。
4. **创建模型提供方**：Models → Create Model Provider，Name `deepseek-flash`，Base URL `https://api.deepseek.com`，Outbound Authentication = API key，Location = Header，Parameter = `Authorization`，Prefix = `Bearer`，Public network；API Key 由负责人输入。Model Service 的 Model Name 必须是真实模型 ID（本环境用 `deepseek-flash`）。
5. **创建 Agent**：Managed Agents → Agent → Custom Create，Name `fa-intervention-policy-demo`，选上面的 Environment 与 Model，System Prompt 见 `config/system-prompt.md`，Skills 勾选 `focusanchor-intervention-policy`。
6. **调试**：Agent → Playground，粘贴 `config/debug-inputs.md` 的输入，核对五键 JSON 输出。

> 平台已有 Skill 资产为 2026-12-13 导入版；2026-12-14 收紧的规则写入了 Agent System Prompt 与 v2 Skill 包。替换资产时导入 v2 zip 即可。完整重建步骤见 `deliverables/2026-12-14-platform-demo/config/runbook.md`。

---

## 5. 启动与登录说明

### 5.1 手机 App

- **无账号登录**。启动后进入 Home（首页），底部为 首页 / 任务 / 焦点。
- 设置页可开启 PIN 锁定（可选），并需开启“专注支持”授权后 Demo 页才能提交。

![手机 App 首页](images/13-phone-home.jpeg){width=30%}

**进入后端 Demo 页**：首页右上角头像 → 设置 → 滑到底部 → **后端联调 Demo**。页面字段：

| 字段 | 说明 |
|---|---|
| 后端地址 | 默认 `http://127.0.0.1:8765`（不能带结尾斜杠） |
| 配对令牌 | 后端启动时打印的令牌；**不是 Runtime API Key** |
| Mock / Replay / Live | 选择本次模式；App 重启默认回到 Mock |
| 任务名称 / 目标 | 例如“整理数据库实验报告” / “我知道要完成但不想动” |
| 提交任务 | 先写授权，再发起规划；显示 AWAITING_CONFIRMATION 或失败状态 |

- 另一条入口：**任务页 → 主动求助**，进入 StepSession（help 模式），同样可设置后端地址、配对令牌与模式并提交。
- 若提示“请先在设置中保存专注支持授权”，先到设置开启对应授权。
- 确认前不创建 Task / Action；接受后显示卡片；拒绝不落库。

### 5.2 平台控制台

- 需要用**华为云账号登录**（项目负责人操作）；区域必须为 cn-southwest-2。
- 模型 API Key、Runtime 入站 Key 只在控制台或本机 DPAPI 中输入，**不进入仓库、截图与聊天**。
- 本地后端只认配对令牌；Runtime 入站 Key 只由受控启动脚本注入环境变量。

---

## 6. 关键功能操作流程

### 流程 A：本地“低负担第一步”（Mock 规则）

```powershell
node docs/demo-v1/run-demo.mjs A
node docs/demo-v1/run-demo.mjs A --confirm-step
```

第一张展示：候选第一步、AWAITING_CONFIRMATION、确认前 tasks/actions/outbox 均为 0。

![Demo A 候选](images/02-local-A-propose.png){width=100%}

确认后：生成卡片（start / complete / change / pause），tasks/actions/outbox 变为 1；设备为离线模拟，不代表真实送达。

![Demo A 确认后](images/03-local-A-confirm.png){width=100%}

### 流程 B：本地 MCP 查询（授权 + 合成数据）

```powershell
node docs/demo-v1/run-demo.mjs B                 # 未授权：0 次工具调用
node docs/demo-v1/run-demo.mjs B --permit-tool   # 授权后：查询 1 次
node --test docs/demo-v1/local-mcp.test.mjs      # 11/11
```

![未授权 0 次调用](images/05-local-B-no-permission.png){width=100%}

![授权后执行 1 次](images/06-local-B-permit-tool.png){width=100%}

注意：`requestsReceived: 3` 是 HTTP 层（初始化/发现/调用），`toolCallsExecuted: 1` 才是真正执行；两者不可混。

![MCP 测试 11/11](images/07-local-mcp-tests.png){width=100%}

### 流程 C：休息时自然结束

```powershell
node docs/demo-v1/run-demo.mjs C
```

输出 `SUPPORT_ONLY`：无任务、无卡片、无工具调用，`realRequests: 0`。

![Demo C 支持性结束](images/04-local-C-rest.png){width=100%}

### 流程 D：AgentArts 介入策略 Skill

- Skill 详情（v1 导入版）与单智能体挂载：

![Skill 详情](images/08-platform-skill-detail.png){width=85%}

![Agent 挂载 Skill](images/09-platform-agent-mounted.png){width=85%}

- 三条已验证决策（2026-12-14，Playground）：

| 输入要点 | 输出 |
|---|---|
| 晚间 + 数据良好 + 3 次重复起步 + 无 resumableAction | **INTERVENE** / REPEATED_START_PATTERN |
| 夜间勿扰 | **ABSTAIN** / QUIET_HOURS |
| dataQuality=unknown | **ASK** / NEEDS_CLARIFICATION |

![INTERVENE](images/10-platform-intervene.png){width=85%}

![ASK](images/12-platform-ask.png){width=85%}

![ABSTAIN](images/11-platform-abstain.png){width=85%}

> 该 Skill 是“规则 + LLM 依据契约”的介入判断演示，不是训练好的 M1/M2，也不接入手机 Channel C；G0 仍由本地执行。

### 流程 E：手机 Live E2E（模拟器）

1. 预检并启动 Live 后端（见 4.3），端口桥接（见 4.4），记下本次配对令牌。
2. App 启动 → 任务页 → 主动求助（或 设置 → 后端联调 Demo）→ 填 `http://127.0.0.1:8765` 与令牌 → 选 **Live** → 提交合成任务。
3. 等待约 17–22 秒（平台慢启动可能到 45 秒；旧包读取超时 25 秒，必要时重试或重建 HAP）。
4. 显示“规划建议·尚未确认”，对应正式任务数为 0。

![等待确认](images/14-phone-live-awaiting.png){width=38%}

5. 点“确认第一步”后生成任务；强停重启 App，任务与同一 Action 仍在。

![重启后恢复](images/15-phone-live-restored.jpeg){width=38%}

6. 本地分支：提交“先别给我安排任务，缓一下” → 支持性回应；提交“继续 + 任务名” → 恢复既有任务，无额外云调用。

![支持分支](images/16-phone-live-support.jpeg){width=38%}

![恢复既有行动](images/17-phone-live-resumed.jpeg){width=38%}

7. 断线安全失败：停掉本地后端再提交，显示 DEPENDENCY_FAILED，不降级为 Mock。

![断线安全失败](images/18-phone-live-offline-failure.jpeg){width=38%}

- 2026-12-07 记录：1 次真实调用、HTTP 200、22.368s、STEP 4 步；2026-12-13 复核：17.48s 成功、确认后 SYNC_RETRYABLE。
- 均为**手机模拟器**证据；真实手机—手表配对 / ACK 未验证。

### 流程 F：手表（Mock 界面）

手表原型提供闪念记录、当前一步、完成 / 换一步 / 暂停；下图来自 `MOCK_WATCH` 模拟数据，**不代表真实手表配对或送达**。

![手表 Mock 接收](images/19-watch-mock-received.png){width=28%}

![手表 Mock 完成](images/20-watch-mock-completed.png){width=28%}

![手表 Mock 暂停](images/21-watch-mock-paused.png){width=28%}

---

## 7. 常见问题排查

| 现象 | 原因 | 处理 |
|---|---|---|
| 手机提示“后端不可达或响应无效” | 后端没起 / rport 没配 / 令牌不一致 | 起后端、hdc rport、填当前打印的配对令牌 |
| 提示“请先在设置中保存专注支持授权” | App 内未授权 | 设置里开启专注支持 |
| Invalid local backend configuration | URL 多了结尾斜杠或令牌格式不对 | 用 http://127.0.0.1:8765 与 24–128 位令牌 |
| 后端返回 401 UNAUTHORIZED | 用了上一次进程的令牌 | 重启后令牌会变，填当前值 |
| 返回 403 LIVE_NOT_ENABLED | 未带预算启动或预算已用完 | 重启：-LiveBudget N |
| 502 AGENTARTS_API_KEY_UNAVAILABLE | 没用受控脚本启动 | 必须用 start-channel-u-protected.ps1 |
| 502 AGENTARTS_TIMEOUT | 平台冷启动超过 45s | 等平台预热重试；预算已扣，注意次数 |
| 平台 Playground 报模型连接/超时 | 模型提供方不可达 | 换可用 provider（本环境 deepseek-flash 可用；旧 providerdeepseek 超时） |
| 平台 Environment 下拉为空 | 没有环境 | 先创建 Environment（Public network） |
| 输出 reasonCode 不在枚举 | 模型未严格遵循 | 已把白名单写入 System Prompt；重跑验证 |
| App 25 秒超时 | 旧 HAP 读取超时 25s | 重新构建安装（源码已改 90s） |

---

## 8. 验证状态与边界

| 项 | 结果 | 级别 |
|---|---|---|
| Node 回归 | 292/292（本分支 tests/*.test.mjs） | E1 |
| 受影响专项 | 26/26；演示服务 8/8；Skill 契约 4/4 | E1 |
| Local MCP 测试 | 11/11 | E1 |
| 平台 Skill 三条决策 | INTERVENE / ABSTAIN / ASK 均通过 | E2 |
| 手机 Live（模拟器） | 2026-12-07 与 2026-12-13 两次成功 | E2 |
| 手机 / 手表构建 | 历史成功（未签名）；本轮 HAP 重建 NOT_RUN | E1/历史 |
| 真实手表配对 / ACK / 真实心率 / 签名 | 未验证 | — |
| 生产 Channel C / 长期用户效果 | 未验证 | — |
| 平台 6 条输入全覆盖 / Skill 资产替换为 v2 | 未完成 | — |

---

## 9. 证据与配置索引

- 平台演示包：`deliverables/2026-12-14-platform-demo/`（14 张截图、agent.json、system-prompt.md、model-provider.md、debug-inputs.md、runbook.md、skill v2 包）
- 本地 MCP：`deliverables/2026-12-14-local-mcp/`（3 张截图 + raw 原文）
- Live 报告：`docs/local-demo/p0-v222-phone-live-e2e-2026-12-07.md`、`docs/local-demo/live-budget-2026-12-13.md`
- 平台登记：`docs/agentarts/platform-registration-2026-12-14.md`
- Skill 契约：`skills/focusanchor-intervention-policy/`
- 本地 Demo 命令与报告：`docs/demo-v1/`

> 截图来源：终端类截图由真实运行输出渲染（原文在 `raw/`）；平台类为控制台实际截图；手机类为模拟器实际截图；手表类为 Mock 截图。未验证项不得在材料中升级为已实现或真机验证。
