# FocusAnchor 系统运行与技术说明（按目录重排版）

**版本**：2026-12-15 · 分支 `codex/dsh-1213-skill-mcp`（PR #3 草稿） · 基线 `codex/release-candidate-20261207`
**仓库**：https://github.com/wgoodzperfectx/FocusAnchor

> 排版说明：本文件把 2026-12-15《系统运行说明》按初定目录重新组织，只保留运行说明能直接支撑的小节；编号沿用给定目录。命令与配置路径相对**仓库根目录**，图片相对本文件所在目录。文末列出未覆盖小节与对齐建议。

---

## 第一章 系统总体架构设计

### 1.1 核心功能概览

FocusAnchor 面向行动启动与任务恢复：用户主动输入目标或选择任务时，系统给出一个具体、可修改、可拒绝的第一小步；用户确认后才保存 Task / Action，并可在手机与手表上查看；授权情境下由 G0 决定是否允许介入，再由 M1/M2 判断建议、询问、延后或沉默。系统显式区分 Mock / Replay / Live 三种模式与真实/模拟来源。

| 组件 | 位置 | 作用 |
|---|---|---|
| 手机 App | `entry/` | Home / Task / Focus、主动求助、确认后持久化 Task / Action、后端 Demo 页 |
| 手表 App | `wear/` | 闪念记录、当前一步、完成 / 换一步 / 暂停；独立 Mock 接收器 |
| 本地后端 | `scripts/focusanchor-demo-server.mjs` | 仅监听 127.0.0.1:8765；Mock / Replay / Live；配对令牌；预算控制 |
| AgentArts 工作流 | 平台 `FA_TaskPlanner_v0_1` | Start → Foundation Model → End，生成 STEP / CLARIFY / ERROR |
| 介入策略 Skill | 平台 `focusanchor-intervention-policy` + 单智能体 `fa-intervention-policy-demo` | 按上下文输出 INTERVENE / ASK / DEFER / ABSTAIN |
| Local MCP | `docs/demo-v1/local-mcp.mjs` | 回环 HTTP + MCP JSON-RPC 只读课程查询（合成数据） |
| 建模研究 | `research/` | M1/M2 离线结果；外部泛化未通过，不进入生产主动介入 |

**核心闭环**：用户请求或授权事件 → 校验 / G0 → 规划或策略判断 → 待确认建议 → 用户接受 / 修改 / 拒绝 → 手机保存 Task / Action → 状态投影与恢复 → 反馈与日志。**“模型建议”不等于“用户接受”、不等于“已持久化”、不等于“设备已送达”。**

| 模式 | 是否联网 | 用途 |
|---|---|---|
| Mock | 否 | 手机本地规则，零配置演示 |
| Replay | 仅本机 | 本机 HTTP + 历史响应结构回放 |
| Live | 是（AgentArts Runtime） | 真实模型生成，需受控凭据与预算授权 |

### 1.2 设计原则与总体架构

![系统架构](images/01-architecture.png){width=100%}

设计原则：

1. **人的控制权优先**：用户可确认、修改、拒绝、暂停、停止与撤销授权；确认前不创建 Action。
2. **G0 不可被模型覆盖**：授权、勿扰、频率预算、停止与撤权由本地门控执行；模型只能在允许范围内选择。
3. **建议与执行分离**：Agent 只生成候选，手机 Workflow 与 App 服务负责校验、确认和持久化。
4. **单一权威状态源**：手机 App 拥有 Task / Action 的权威状态；手表与卡片是投影与反馈端，不另存第二套真相。
5. **模式与来源显式**：Mock / Replay / Live 分别标注；`unknown`、服务不可用、授权撤销都是正式结果。
6. **受控边界**：Runtime Key 只在受控后端；本地后端校验 SSE、Schema 与事件关联，失败不降级为 Mock。

总体架构分为四层：手机交互层、本地受控后端、AgentArts 云端规划 / 策略层、设备与适配层；建模研究隔离在 `research/`，不直接生产触达。

### 1.3 双通道事件输入机制（Channel U / Channel C）

| 维度 | Channel U / USER_REQUEST | Channel C / AUTHORIZED_CONTEXT_EVENT |
|---|---|---|
| 触发 | 用户主动创建、恢复、求助、闪念 | 已授权的时间、任务状态、行为、位置或抽象生理事件 |
| 门控 | 基础授权与安全检查 | 必须先过 G0（授权、勿扰、预算、停止、数据范围） |
| 策略 | 不调用 M2 判断是否打扰 | 由 M1 估计情境、M2 选择 INTERVENE / DEFER / ASK / ABSTAIN |
| 输出 | 候选计划（STEP / CLARIFY / ERROR）或支持性回应 | 经许可的建议、询问、延后或沉默 |
| 当前状态 | 已有用户请求 Live 集成 | 生产链路未部署；本地为 Mock / 规则，平台 Skill 为独立演示 |

事件携带 `eventId`、`correlationId`、`schemaVersion` 等关联字段，用于追踪、去重和过期判断。Channel C 的 DEFER 在执行前必须重新检查 G0；ABSTAIN 不产生通知、询问或 Action。

---

## 第二章（标题待确认）

> 原目录直接从 2.3 开始，本章标题与 2.1 / 2.2 待确认；以下保留原编号。

### 2.3 Context Estimation 与 Intervention Policy（M1/M2）

- **M1 / Context Estimator**：接收经授权的多源信号（时间、任务状态、历史摘要、可选抽象生理摘要），输出带来源、时间戳、质量与 `unknown` 的情境特征；不诊断、不把心率直接当作情绪或专注结论。
- **M2 / Intervention Policy**：在 G0 允许的范围内选择 `INTERVENE / DEFER / ASK / ABSTAIN`，附 reason code 与 policy version；不实现 UI、不绕过 G0、不直接写 Task。
- **当前实现**：M1/M2 为离线研究（M1 外部泛化未通过；M2 使用通知点击代理，`need_score = null`），不进入生产触达。平台侧的单智能体 Skill 是“规则 + LLM 依据契约”的介入判断演示，承载同一决策契约，不是训练模型，也未接入手机 Channel C。

![Agent 挂载 Skill](images/09-platform-agent-mounted.png){width=85%}

### 2.4 G0 授权与安全门控机制

G0 在本地执行，检查项包括：授权是否有效（consent version / scope / grantIds）、事件来源与适配器、事件是否过期、勿扰时段、频率预算、用户是否停止或撤回授权、数据范围是否允许。任一不满足即拒绝或选择 ABSTAIN，模型不得覆盖。

已由本地自动化覆盖的规则包括：未授权情境事件在进入 M1/M2 前被拦截（WF-06）、勿扰阻止主动处理与交付（WF-07）、撤销授权使待确认与延期失效（WF-17）、缺失信号保持缺失（WF-16）、DEFER 执行时重新检查授权（WF-09）。本地后端还要求先调用 `/v1/consent` 并在提案时携带一致版本。

当前 Channel C 生产链路未部署，G0 的完整运行时验收仍属待验证范围。

### 2.5 Agent Workflow 与任务执行编排

平台工作流 `FA_TaskPlanner_v0_1` 为 `Start(query) → Foundation Model → End(result)`，输出严格 JSON：`resultType` 为 STEP / CLARIFY / ERROR，并包含 `title / userGoal / steps / question / errorCode` 及关联 ID。本地后端通过 `POST /v1/planner` 调用 Runtime，只接受成功终结事件、关联 ID 一致的完整输出，失败安全，不伪造成功。

手机 Workflow 校验返回的 TaskPlan，展示“规划建议·尚未确认”；用户接受后才生成 Task / Action 并持久化。支持与恢复（“先别给我安排任务”“继续 + 任务名”）由本地 Workflow 分支处理，不产生额外云调用。

### 2.6 用户控制与 Human-in-the-loop 机制

- **确认**：接受、修改（产生新 revision 并重新确认）、拒绝、暂停；确认前正式任务数为 0。
- **停止与休息**：用户明确休息或停止时进入支持性结束，不创建任务、卡片或工具调用。

![Demo C 支持性结束](images/04-local-C-rest.png){width=100%}

- **撤权**：撤销后停止使用相关数据，待确认草稿失效；后续事件返回拒绝或 BLOCKED。
- **可见状态**：界面显示 规划建议·尚未确认 / AWAITING_CONFIRMATION / SYNC_RETRYABLE 等真实状态，不把生成文本当作执行回执。

---

## 第三章 Agent 核心能力与实现

### 3.2 Task Planning 与结构化任务输出

规划输出是严格 JSON 对象，顶层恰好包含 `resultType / sourceEventId / correlationId / title / userGoal / steps / question / errorCode` 八个键：

- `STEP`：1–5 个具体步骤，第一步约 1–2 分钟内可开始；`title` 非空。
- `CLARIFY`：steps 为空，`question` 为一个最小问题。
- `ERROR`：`errorCode` 取 `INVALID_INPUT / OUT_OF_SCOPE / SAFETY_HANDOFF_REQUIRED` 之一，其余字段为空。
- `sourceEventId` 与 `correlationId` 原样回显；不添加 Markdown、解释或代码围栏；不声称已执行、已保存或已送达。

本地端按严格 Schema 校验平台输出；非法结果标记 `FAILED_SAFE` 或 `AGENTARTS_DRAFT_INVALID_SCHEMA`，不会产生 Action。历史 Live 实例：`HTTP 200、22.368 s、STEP 4 步`（2026-12-07）。

### 3.4 Skill / MCP 工具能力

**介入策略 Skill（平台）**：`focusanchor-intervention-policy` 已导入 AgentArts，挂载到单智能体 `fa-intervention-policy-demo`（Skills 1/50），模型 `deepseek-flash`。输出五键：`decision / reasonCode / oneLineRationale / candidateAction / policyVersion`；共 8 条固定样例与契约测试。

![Skill 详情](images/08-platform-skill-detail.png){width=85%}

三条已由 Playground 验证：

| 输入要点 | 输出 |
|---|---|
| 晚间 + 数据良好 + 3 次重复起步 + 无 resumableAction | INTERVENE / REPEATED_START_PATTERN |
| 夜间勿扰 | ABSTAIN / QUIET_HOURS |
| dataQuality=unknown | ASK / NEEDS_CLARIFICATION |

**Local MCP**：仅监听 127.0.0.1，工具只有只读 `lookup_course_resources`，返回 `LOCAL_MCP_SYNTHETIC` 合成课程资源；未授权时 0 次调用，授权后执行 1 次，HTTP 层 `requestsReceived = 3` 不可与工具执行数混淆。本地测试 11/11；**云端 MCP 绑定未验证**。

![未授权 0 次调用](images/05-local-B-no-permission.png){width=100%}

![授权后执行 1 次](images/06-local-B-permit-tool.png){width=100%}

### 3.5 AgentArts 工作流设计与受控执行

- Runtime：`focusanchorv222demo`（profile `v222`），通过 Bearer API Key 调用 `/runtimes/{name}/invocations?endpoint=Latest`；旧 `focusacnhordemov1` 作为 `legacy` 保留回滚。
- 本地后端对 SSE 做严格校验（终结事件、status 成功、execution_id、关联 ID、Schema），失败不重试、不降级为 Mock。
- Live 预算为进程级显式上限（`-LiveBudget 0..10`，默认关闭），每次受理扣 1 次，失败不退回；超时：App 读取 90 s、Runtime 85 s、工作流 95 s（源码）。
- 受控凭据由受控启动脚本从当前用户 DPAPI 读取并注入环境变量；配对令牌独立于 Runtime Key。

### 3.6 异常处理、确认机制与执行边界

- 平台错误映射为 `AGENTARTS_TIMEOUT / HTTP_ERROR / NOT_COMPLETED / INVALID_OUTPUT / DRAFT_INVALID_SCHEMA` 等安全失败；手机显示 FAILED_SAFE / DEPENDENCY_FAILED，不切换为 Mock、不创建任务。
- 失败场景证据：本地后端真实关闭后的断线失败截图（见 6.7）。
- 确认边界：接受前只展示候选；接受后卡片仅在本页展示，设备回执为离线模拟，不声称真实送达。
- 边界：本地 Live 为模拟器证据；真实手表配对 / ACK、真实心率、签名身份、生产 Channel C 均未验证。

---
## 第五章 多端系统实现与运行机制

### 5.1 HarmonyOS 手机端实现

手机模块 `entry/` 包含 Home、Task、Focus、Settings、StepSession（主动求助）与 BackendDemo（后端联调 Demo）页面；需要 `ohos.permission.INTERNET`，通过本地 HTTP 访问受控后端。构建与安装见附录 A。源码中后端读取超时已调整为 90 s（`BackendDemoClient.ets`、`ChannelUHttpPlanner.ets`）；**本轮未重建 HAP**，模拟器上可能是 25 s 的旧包。

![手机 App 首页](images/13-phone-home.jpeg){width=30%}

后端 Demo 页字段：后端地址（默认 `http://127.0.0.1:8765`）、配对令牌（非 Runtime Key）、Mock / Replay / Live、任务名称与目标、提交任务。提交前需在设置中开启专注支持授权；状态显示 AWAITING_CONFIRMATION / FAILED_SAFE 等真实结果。

### 5.2 手表端交互与状态展示

手表模块 `wear/` 提供闪念入口、当前一步与完成 / 换一步 / 暂停；`WearMockReceiver.ts` 在独立 Mock 中演示固定任务与 ACK，不写真实 KV、不跨重启持久化。以下为 `MOCK_WATCH` 历史截图，**不代表真实手表配对或送达**。

![手表 Mock 接收](images/19-watch-mock-received.png){width=28%}

![手表 Mock 完成](images/20-watch-mock-completed.png){width=28%}

![手表 Mock 暂停](images/21-watch-mock-paused.png){width=28%}

### 5.3 Task 持久化与跨端同步

- 手机 App 是 Task / Action 的权威状态源，服务与事务保存状态；本地 Demo 的确认写入仅存在于对应进程内存（Demo 脚本），手机 Live 演示中的 Task / Action 通过 App 持久化。
- Live E2E 中已观察：强停重启后任务与同一 `actionId`、`in_progress`、`revision 2` 保留（模拟器）。
- 跨端：手机通过分布式 KV `focux_watch_sync` 投影任务，手表反馈经事件与 ACK 回传；真实设备配对、收件回执与重连未验证。

### 5.4 Event / ACK 与状态回执机制

- 事件格式：`{eventId, taskId, actionId, baseRevision, type, origin:"watch", createdAt}`，type 为 `start / resume / pause / complete / change`。
- ACK：`{eventId, status, currentRevision?}`；`applied / duplicate / session_only` 为已处理，`conflict / missing / needs_step` 为拒绝或需要下一步。手机 reducer 为最终裁决方；旧 revision 或 action 不匹配返回 conflict。
- 重试：同一事件重试复用 eventId；ACK 丢失时重复事件返回 duplicate；暂无独立 Task Received / delivery ACK。
- 验证：本地回放与 Mock 自动化覆盖丢 ACK、幂等、旧版本、暂停/恢复 Session、离线队列；**REAL_DEVICE_VERIFIED 未完成**。

### 5.5 Agent、App 与设备之间的数据流转

1. 手机 App 发起用户请求 → 本地后端（配对令牌）→ 后端以 Bearer Runtime Key 调用 AgentArts Runtime。
2. Runtime 返回严格 SSE；本地校验后返回 `PlannerOutcome`；手机校验并展示待确认建议。
3. 用户确认 → 手机 Workflow / App 服务保存 Task 与 Action → 任务投影写入同步存储 → 手表读取并反馈。
4. 个人上下文、Local MCP 与本地数据留在手机 / 本机进程；原始心率、音频、精确位置不进入云端 Agent。

---

## 第六章 核心功能展示与测试验证

### 6.1 测试环境与测试方案

| 项 | 配置 |
|---|---|
| 系统 | Windows，PowerShell |
| Node.js | v24.13.0（直接运行仓库 .ts 导入） |
| Python | 3.14.2（手表素材检查） |
| 模拟器 | Pura 90 Pro 模拟器，HDC `127.0.0.1:5555` |
| 后端 | Node，`127.0.0.1:8765`，hdc rport |
| 平台 | AgentArts，区域 cn-southwest-2 |
| 数据 | 合成任务、合成课程资源、合成历史；无真实个人数据 |

测试层级：本地自动化（E1）→ 本地模拟器 / 平台单端（E2）。本轮未做真机、真实手表配对与用户研究。

### 6.2 场景 A：用户主动请求专注陪伴

1. 本地规则演示（低负担第一步）：`node docs/demo-v1/run-demo.mjs A` 输出候选；确认前 tasks / actions / outbox 均为 0。

![Demo A 候选](images/02-local-A-propose.png){width=100%}

2. 确认后（`run-demo.mjs A --confirm-step`）生成卡片（start / complete / change / pause），tasks / actions / outbox 变为 1；设备为离线模拟。

![Demo A 确认后](images/03-local-A-confirm.png){width=100%}

3. 手机 Live（模拟器）：任务页 → 主动求助 → 选 Live → 提交合成任务；平台返回 STEP，界面显示“规划建议·尚未确认”，确认前无任务。

![等待确认](images/14-phone-live-awaiting.png){width=38%}

4. 接受第一步后任务出现；强停重启后同一 Action 保留。

![重启后恢复](images/15-phone-live-restored.jpeg){width=38%}

### 6.3 场景 B：闪念记录与任务恢复

- 闪念入口与编辑（手表界面历史素材，属手表原型能力；不作真实设备验证）：闪念不自动转为 Task，需用户明确选择。

![闪念入口](images/22-watch-flashnote-entry.jpeg){width=20%}

![闪念编辑](images/23-watch-flashnote-editor.jpeg){width=20%}

- 任务恢复：Live 模式下提交“先别给我安排任务，缓一下”得到支持性回应，无新任务 / Action；提交“继续 + 任务名”恢复原任务与进度，无额外云调用。

![支持分支](images/16-phone-live-support.jpeg){width=38%}

![恢复既有行动](images/17-phone-live-resumed.jpeg){width=38%}

### 6.4 场景 C：授权情境下的主动建议

平台单智能体（挂载 Skill）已验证三类决策：重复起步 → INTERVENE（并从任务推导候选动作）；夜间勿扰 → ABSTAIN；数据未知 → ASK。输出含固定 `reasonCode` 与 `policyVersion: skill-v1`。

![INTERVENE](images/10-platform-intervene.png){width=85%}

![ABSTAIN](images/11-platform-abstain.png){width=85%}

![ASK](images/12-platform-ask.png){width=85%}

边界：这是**平台单端演示**，输入的情境特征由调用方提供；不是手机 App 的 Channel C 生产链路，G0 仍由本地执行，Skill 不是训练模型。本地 Channel C 目前只有 Mock / 研究与协议。

### 6.5 场景 D：跨端任务协同与状态同步

- 手表 Mock 展示任务接收、完成、暂停与 ACK 语义（见 5.2 截图）；本地回放测试覆盖丢 ACK、重复、旧版本与离线队列。
- 真实手机—手表分布式配对、同账号信任、真实收件回执与重连收敛均**未验证**；不能把 `put` 成功或 Mock 界面当作真实送达。

### 6.6 功能测试用例与运行结果

| 测试 / 用例 | 结果 | 级别 |
|---|---|---|
| Node 全量 `tests/*.test.mjs` | 292 / 292 | E1 |
| 受影响专项（演示服务、Channel U、Runtime profile、边界、Skill） | 26 / 26 | E1 |
| 演示服务专项 | 8 / 8 | E1 |
| Skill 契约测试 | 4 / 4 | E1 |
| Local MCP 测试 | 11 / 11 | E1 |
| 平台 Skill 三条决策 | INTERVENE / ABSTAIN / ASK 均通过 | E2 |
| 手机 Live（模拟器） | 2026-12-07 与 2026-12-13 两次成功 | E2 |
| 构建 | 历史 entry 33 / wear 34 任务成功（未签名）；本轮 HAP 重建 NOT_RUN | 历史 |
| 真实手表配对 / ACK / 真实心率 / 签名 | 未验证 | — |
| 用户研究 | NOT_RUN | — |

复现命令见附录 A；测试证据路径见附录 E。

### 6.7 系统边界、异常场景与失败降级

| 异常 / 边界 | 表现 | 处理 |
|---|---|---|
| 后端未启动 / rport 未配置 | 后端不可达 | 检查服务与端口桥；不切换 Mock |
| 配对令牌不一致 | 401 | 使用当前进程令牌 |
| 预算未启用或耗尽 | 403 LIVE_NOT_ENABLED | 重启并显式设置预算 |
| 未用受控脚本启动 | 502 AGENTARTS_API_KEY_UNAVAILABLE | 使用受控启动脚本 |
| 平台超时 | AGENTARTS_TIMEOUT | 失败安全；预算已扣，不自动重试 |
| 平台返回非预期 Schema | DRAFT_INVALID_SCHEMA | 安全失败，不生成 Action |
| 本地后端真实关闭 | 手机显示 DEPENDENCY_FAILED | 不降级为 Mock |

![断线安全失败](images/18-phone-live-offline-failure.jpeg){width=38%}

边界：Live 仅模拟器；真实设备回执、生产 Channel C、真实心率、签名身份与长期用户收益均未验证。

---

## 第七章 应用价值与未来发展

### 7.2 当前技术局限与适用边界

- M1 外部泛化未通过（WESAD 内部结果 / NURSE 外部测试 FAIL）；M2 使用通知点击代理，不能等同真实介入需要或收益。
- Channel C 生产链路未部署；平台 Skill 与单智能体为演示用代演，不是训练模型，也未接入手机。
- 真实手机—手表配对与 ACK、真实心率、签名与上架未验证；Live 为模拟器证据。
- 平台只验证 3 条关键用例；Skill 平台资产仍为 2026-12-13 导入版；本轮未重建 HAP。

### 7.4 当前用户反馈与量化指标

- **用户反馈 / 用户研究：NOT_RUN**（仅方案设计与内部走查，未招募真实用户）。
- 当前可量化指标：本地自动化 292/292、专项 26/26、MCP 11/11、平台 3 条决策、Live 1 次 22.368 s（2026-12-07）与 17.48 s（2026-12-13）、确认前任务 0 / 确认后 1、重启后同一 Action 保留。上述为工程与单端指标，不代表用户收益。

---

## 附录

### A. 系统部署与操作指引

#### A.1 环境准备

Windows 10/11；Node.js 24.x；Python 3.x（可选）；Git；DevEco Studio 26 + OpenHarmony SDK + 模拟器；HDC；Chrome（仅控制台）。无需 npm install 或数据库。已验证版本：Node v24.13.0、Python 3.14.2、Git 2.52。

#### A.2 获取代码

```powershell
git clone https://github.com/wgoodzperfectx/FocusAnchor.git
cd FocusAnchor
git checkout codex/dsh-1213-skill-mcp
```

#### A.3 本地 CLI（零安装）

```powershell
node --test tests/*.test.mjs
node --test --test-timeout=90000 tests/*.test.mjs docs/demo-v1/*.test.mjs
python tests/test_wear_v33_assets.py
```

#### A.4 构建并安装手机 App

1. DevEco Studio 26 打开仓库根目录并 Sync。
2. 选择 `entry` 模块 → Build → Build Hap(s)。
3. 安装并启动：

```powershell
& '<SDK>\toolchains\hdc.exe' list targets
& '<SDK>\toolchains\hdc.exe' install -r <entry-default-signed.hap>
& '<SDK>\toolchains\hdc.exe' shell aa start -b com.focusanchor.focuxanchor -a EntryAbility
```

手表模块用同样方式构建 `wear`。历史构建成功但未签名；本轮未重建 HAP。

#### A.5 启动本地后端

Mock / Replay：

```powershell
node scripts/focusanchor-demo-server.mjs
# FocusAnchor Demo: http://127.0.0.1:8765
# Pairing token: <每进程变化>
# Live budget: disabled
```

Live：

```powershell
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -Preflight -RuntimeProfile v222
powershell -NoProfile -File scripts/store-agentarts-runtime-inbound-key.ps1 -RuntimeProfile v222
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -LiveBudget 3 -RuntimeProfile v222
```

检查：`(Invoke-WebRequest http://127.0.0.1:8765/health -UseBasicParsing).Content`。

#### A.6 手机访问本机后端

```powershell
& '<SDK>\toolchains\hdc.exe' list targets
& '<SDK>\toolchains\hdc.exe' -t <实际序列号> rport tcp:8765 tcp:8765
```

#### A.7 启动 App 与进入 Demo

- App 无账号登录；启动后进入首页。设置页可开启 PIN 与专注支持授权。
- 进入方式一：设置 → 后端联调 Demo → 填地址与配对令牌（非 Runtime Key）→ 选 Mock / Replay / Live → 填任务 → 提交。
- 进入方式二：任务页 → 主动求助 → 填同样配置后提交。
- 提交前需已在设置开启专注支持授权；App 重启默认回到 Mock。

#### A.8 AgentArts 平台部署

1. 登录华为云控制台（项目负责人操作），区域 cn-southwest-2。
2. My Assets → Skill → 导入 `deliverables/2026-12-14-platform-demo/config/skill/focusanchor-intervention-policy-skill-v2.zip`。
3. Managed Agents → Environment → Create Environment：Name `fa-intervention-demo-env`，Public network。
4. Models → Create Model Provider：Name `deepseek-flash`，Base URL `https://api.deepseek.com`，API key / Header / `Authorization` / Prefix `Bearer` / Public network；Key 由负责人输入；Model Name 为真实模型 ID。
5. Managed Agents → Agent → Custom Create：Name `fa-intervention-policy-demo`，选上述 Environment 与 Model，System Prompt 用 `config/system-prompt.md`，Skills 勾选 `focusanchor-intervention-policy`。
6. Agent → Playground，使用 `config/debug-inputs.md` 的输入验证五键 JSON。

#### A.9 常见问题

见 6.7 与 7.2；补充：模型提供方旧 `providerdeepseek` 调用超时，改用 `deepseek-flash` 后成功；平台 Environment 为空需先创建。

### B. Agent 工作流及关键配置说明

| 项 | 值 |
|---|---|
| 平台工作流 | `FA_TaskPlanner_v0_1`，Start(query) → Foundation Model → End(result) |
| Runtime | `focusanchorv222demo`（v222 profile）；旧 `focusacnhordemov1` 保留回滚 |
| 调用 | `POST /runtimes/{name}/invocations?endpoint=Latest`，Bearer API Key |
| 输入 | `inputs.query`（JSON 字符串，含 schemaVersion、channel、关联 ID、userGoal 等） |
| 输出 | 八键 JSON；STEP/CLARIFY/ERROR |
| 本地后端 | `scripts/focusanchor-demo-server.mjs`；默认端口 8765；配对令牌；Live 预算 |
| Skill / Agent | `focusanchor-intervention-policy` 导入 2026-12-13；`fa-intervention-policy-demo`；模型 `deepseek-flash` |
| 配置包 | `deliverables/2026-12-14-platform-demo/config/`（agent.json、system-prompt.md、model-provider.md、runbook.md、skill v2） |

### C. 关键代码片段与数据处理说明

Live 预算（`scripts/focusanchor-demo-server.mjs` 节选）：

```js
let liveRemaining = resolvedLiveBudget;
if (body.mode === 'live' && liveRemaining < 1) {
  return { http: 403, payload: { status: 'BLOCKED', code: 'LIVE_NOT_ENABLED' } };
}
if (body.mode === 'live') liveRemaining -= 1; // Consumed before transport; never retry.
```

App 读取超时（`entry/src/main/ets/services/BackendDemoClient.ets`）：

```ts
extraData: JSON.stringify(body), connectTimeout: 5000, readTimeout: 90000
```

Skill 输出样例（`skills/focusanchor-intervention-policy`）：

```json
{"decision":"INTERVENE","reasonCode":"REPEATED_START_PATTERN","oneLineRationale":"过去三个晚上都从课程作业要求开始，这次可沿用。","candidateAction":"打开课程作业要求，写下第一行要交的内容。","policyVersion":"skill-v1"}
```

数据处理：所有演示输入为合成任务与合成历史；原始心率、音频、精确位置不进入云端；配对令牌与 Runtime Key 分离；Runtime Key 经当前用户 DPAPI 保存并由受控脚本注入；日志诊断只输出白名单字段（事件、耗时、HTTP 状态、SSE 事件名），不序列化请求体、Token 或凭据。

### D. Demo 截图与演示视频索引

| 编号 | 文件 | 来源 / 说明 |
|---|---|---|
| 01 | images/01-architecture.png | 系统架构图（竞赛素材） |
| 02–03 | local-A-propose / confirm | 本地 Demo A 真实输出渲染（raw/ 有原文） |
| 04 | local-C-rest | 本地 Demo C 真实输出渲染 |
| 05–07 | local-B / mcp tests | 本地 MCP 真实输出渲染 |
| 08–12 | platform-* | AgentArts 控制台实际截图（Skill 详情、挂载、三条决策） |
| 13 | phone-home | 手机模拟器截图 |
| 14–18 | phone-live-* | 2026-12-07 手机模拟器 Live 截图 |
| 19–21 | watch-mock-* | 2026-12-01 手表 Mock 截图 |
| 22–23 | watch-flashnote-* | 手表闪念入口 / 编辑（历史素材） |

演示视频：本轮未制作与登记（NOT_RUN）；如需，请补充录制并在此登记。

### E. 测试记录、模型实验及补充材料

> 口径说明：不同日期、分支与工作树下的用例集合不同（如 187、204、208、219、230、249、255、261、270、274、292、327 等），**不可相加**；entry 33 / wear 34 指构建任务数，不是测试通过率。以下除注明“本轮”外均为历史记录，本轮未重新执行。

#### E.1 工程与产品测试时间线

| 日期 | 范围 | 结果 | 说明 |
|---|---|---|---|
| 2026-11-16 | 集成树：Workflow / 手机 / 手表 / AgentArts 适配器 | 集成 Node 19/19；手表 10/10；素材 9 项；Workflow 源 187/187；适配器 9/9；手机与手表 SDK 构建通过 | 手机 UX 树 57/59，2 项因缺少 Mock 文件失败；模拟器、真机、AgentArts API 未运行 |
| 2026-11-17 | 手机 App 全量 | 208/208 | PlannerOutcome（STEP/CLARIFY/ERROR）兼容与严格校验；手机 Hvigor 构建成功 |
| 2026-11-19 | 手机 App 全量 | 219/219 | 本地 PlannerOutcome、Channel C 本地路径与 IAM 回调适配测试；手机与手表 SDK 构建通过；真实 API 尚未通过 |
| 2026-11-20 | 手机 App 全量 | 219/219 | 真实 API 联调仍受限；无新增云调用 |
| 2026-11-21 | 本地一键 Demo 与 Node 全量 | Node 230/230；建模测试 7/7；Case U / C / ABSTAIN 通过 | M1/M2 为研究回放或合成 Mock，非生产触达 |
| 2026-11-23 | 零网络定向测试 | 24/24 | 此前一次真实调用返回 FAILED_SAFE，未成功；本轮未再调用 |
| 2026-11-27 | Node 全量与本地后端 | 249/249；Case U / C / ABSTAIN 通过 | 手机与手表 HAP 构建成功；模拟器安装与 Replay 提交完成；Live 未调用 |
| 2026-11-30 | Node 全量 | 255/255 | Channel U HTTP Planner 与手表 Mock 接收器加入；手机与手表构建成功 |
| 2026-12-01 | Node 全量与手表同步 | Node 261/261；手表 Mock / 同步 9/9；手表构建 17 任务成功 | 首次 Live 尝试：HTTP 200 19.299 s、终态 35.804 s，但 App 显示 DEPENDENCY_FAILED；随后通过正常入口完成 Live 闭环：HTTP 200 6.842 s、STEP 待确认、保存与重启恢复 |
| 2026-12-06 | Demo V1 与手机模拟器 | App 270/270；冻结回放 46/46；Demo 与 Skill 43/43；候选 17/17；Live Trial 3/3 | 39 条增量评测：Demo 臂 32 PASS / 0 FAIL / 7 NOT_RUN；V2.2.2 本地路径 2 PASS / 8 FAIL / 29 NOT_RUN；手机 Mock UI 与 HAP 成功 |
| 2026-12-07 | 集成发布候选 | 全量 327/327；手表 17/17；素材 9 项；Demo 37/37；Modeling 自动化 Node 6/6、Python 9/9 | entry 33 / wear 34 构建任务成功（未签名）；Demo A 确认流程通过；未新增 Live |
| 2026-12-07 | V2.2.2 手机 Live E2E | Node 274/274；手机 HAP 构建成功；Live 1 次 HTTP 200、22.368 s、STEP 4 步 | 确认前 0 任务、确认后 1；强停重启后同一 Action 保留；真实关闭本地后端后安全失败；模拟器证据，不是真机跨端 |
| 2026-12-13（本轮） | 本运行说明对应分支 | Node 292/292；专项 26/26；演示服务 8/8；Skill 契约 4/4；Local MCP 11/11 | 新增 Live 预算与超时测试；Live 复核 HTTP 200 17.48 s；确认后 SYNC_RETRYABLE |
| 2026-12-14（本轮） | 平台单智能体 | Skill 三条决策均验证：INTERVENE / ABSTAIN / ASK | 旧模型提供方调用超时；改用 deepseek-flash 后成功；Environment 与 Agent 创建完成 |

#### E.2 失败与未通过记录（保留）

- 2026-11-16：手机 UX 树 57/59，2 项测试因缺少 Mock 文件失败。
- 2026-11-19 至 11-20：真实 AgentArts API 联调受 IAM 路径限制，未取得真实响应。
- 2026-11-23：一次真实调用返回 FAILED_SAFE，未定位成功。
- 2026-12-01：首次 Live 尝试终态已到达但 App 显示 DEPENDENCY_FAILED；同日后续入口验证成功，两者分别记录。
- 2026-12-06：V2.2.2 本地路径 2 PASS / 8 FAIL / 29 NOT_RUN；39 条增量评测中 7 条 NOT_RUN。
- 2026-12-14：旧模型提供方 providerdeepseek 调用超时（连接/超时），非 Skill 或 Agent 挂载问题。
- 始终未验证：真实手表配对 / ACK、真实心率、签名身份、生产 Channel C、长期用户效果；本轮 HAP 重建与用户研究 NOT_RUN；平台 6 条输入全覆盖尚未完成。

#### E.3 模型实验记录（历史，本轮未重跑）

- **M1 / Context Estimator**：基于 WESAD 的内部主体隔离实验；30 / 60 / 120 秒窗口分别对应各自冻结模型；已有 270 条折级与校准结果。NURSE 外部测试 FAIL（外部域 AUROC 约 0.53–0.55，低于可用门槛），不得进入生产主动触达。
- **M2 / Intervention Policy**：基于 MPUD 问卷的通知点击代理，只预测“是否点击”，不等于真实介入需要或收益；need_score = null；当前方法为规则与监督学习，不是 RL。研究回放 executable = false，不可用于生产执行。
- **本地 Demo 的 M1/M2**：2026-11-21 的 U/C/ABSTAIN 演示中，M1 与 M2 的 ABSTAIN 来自研究回放，INTERVENE 来自 Mock；非训练模型在线推理。
- **补充**：2026-12-04 文献阶段核对 31 份 PDF，S12、E04（WESAD）、E06（HeartSteps）、E17（Implementation Intentions）仍缺；知识库本地 Demo 范围批准 37 条、可检索 13 条，不代表全库或平台审批。
- 用户研究：NOT_RUN；现有指标均为工程与模型离线指标，不代表用户收益。

#### E.4 补充材料索引（不含本地路径）

- 截图与图注：见附录 D。
- 平台 Skill / Agent / Environment / 模型配置与重建步骤：见附录 B 与附录 A.8。
- 历史 Live 记录、诊断与确认截图：见附录 D 中手机 Live 图组，及 6.2 / 6.3 正文。
- 模型实验的方法、折级、校准与外部验证：以《FocusAnchor 完整技术档案》建模章节为准，本文不重复其表格与数值。
---

## 未覆盖小节（运行说明无对应内容，需由 V5/V4 技术档案补齐）

- 第二章标题与 2.1 / 2.2
- 3.1 Agent 场景定义与 Intent 设计
- 3.3 Knowledge Base 与 Prompt 构建
- 4.1–4.6 M1/M2 建模方法与技术评估
- 7.1 应用价值与 HCI 设计特点
- 7.3 模型与策略后续优化路线
- 7.5 应用拓展与未来研究方向

> 说明：以上内容在现有 V5/V4 技术档案中有对应章节（例如建模见 V5 `9–12、价值路线见 `17、知识/工具见 `8）；本文件只重排运行说明可支撑的部分，未改写或复制那些章节。
