# Live E2E 预算调整、超时修复与截图（2026-12-13）

原实现每个后端进程只允许 **1 次** live 调用，且在发出请求前就扣减预算；任何一次失败（令牌错误、超时、401）都会让该进程永久返回 `LIVE_NOT_ENABLED`。本轮改为**显式可配置预算**，并修复了一个会让 Live 演示直接失败的超时问题。默认行为仍是关闭。

## 1. 代码变更

| 文件 | 变更 |
|---|---|
| `scripts/focusanchor-demo-server.mjs` | 新增 `liveBudget`（0–10）；每次受理的 live 请求递减；`/health` 返回 `liveRemaining`；CLI 支持 `--live-budget N`；保留 `--allow-live-once` 作为 1 次别名；冲突配置拒绝启动。工作流超时 55s→95s，Runtime 调用 45s→85s，HTTP 请求 70s→120s |
| `scripts/start-channel-u-protected.ps1` | 新增 `-LiveBudget <0..10>`；保留 `-AllowLiveOnce` |
| `scripts/agentarts-runtime-client.mjs`、`scripts/agentarts-apikey-task-planner.mjs` | 传输超时上限 60s→120s |
| `scripts/channel-u-diagnostics.mjs`、`scripts/agentarts-demo-once.mjs` | 诊断耗时上限 60s→150s，避免长调用被截断 |
| `entry/src/main/ets/services/BackendDemoClient.ets` | `readTimeout` 25s→90s |
| `entry/src/main/ets/services/ChannelUHttpPlanner.ets` | `readTimeout` 60s→90s |
| `tests/focusanchor-demo-server.test.mjs` | 新增"预算 3 前三次成功、第四次 403、无自动重试"与非法/冲突配置用例 |

本地验证：`node --test tests/*.test.mjs`，**292/292 通过**；其中演示服务专项 8/8、Skill 契约 4/4。

## 2. 本轮真机（模拟器）Live 实测

设备：Pura 90 Pro 模拟器，`127.0.0.1:5555`；后端 `127.0.0.1:8765`，rport `tcp:8765`；Runtime `focusanchorv222demo`。

| 次 | 结果 | 关键诊断 |
|---|---|---|
| 1 | **超时失败** | 200 at 12.8s，`workflow_started` 后 45s 无终态；平台慢启动 |
| 2 | **成功** | `http_headers 200` 478ms、`first_byte` 478ms、`workflow_finished` 17.48s、`terminal_validated` 17.48s；App 显示 `AWAITING_CONFIRMATION` |
| 确认 | **成功** | `SYNC_RETRYABLE`；页面提示"行动已由后端确认；手表仍离线，卡片仅在此页展示" |

第 2 次调用的 client requestId 为 `9a00dbca-f016-402b-be43-b397e0d259c4`；第 3 次（确认后再次提交）为 `52179337-5106-4e4f-8abb-60abfb0f2198`，18.26s 通过。另用一次独立直连探测确认平台正常：HTTP 200、首字节 1.1s、19.8s 返回 STEP。

## 3. 为什么之前"一直无法规划"

两层超时都过紧，且失败发生在手机侧，表现为"后端不可达或响应无效"：

1. **App `BackendDemoClient` 只等 25 秒**，而后端允许 45 秒。平台一旦慢启动（首字节 12.8s、总时长超过 25s），手机先报 `FAILED_SAFE` 并放弃，后端仍在等待。
2. 后端 Live 传输 45 秒上限对 22–45 秒的冷启动余量不足。
3. 单次预算被失败消耗后，同一进程后续全部 `LIVE_NOT_ENABLED`，看起来像"永远规划不出来"。

本轮已把 App 读取超时提高到 90 秒、后端传输提高到 85 秒、工作流 95 秒。**注意：本轮未重新构建/安装 HAP**，模拟器上仍是 25 秒的旧包；12-15 演示前建议重新构建，或在平台已预热时演示（本轮成功调用为 18.3 秒，落在旧包 25 秒内）。

## 4. 运行顺序

```powershell
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -Preflight -RuntimeProfile v222
node scripts/focusanchor-demo-server.mjs                      # 先用 Replay 验证链路
& 'D:/Tools/DevEco26/DevEco Studio/sdk/default/openharmony/toolchains/hdc.exe' -t 127.0.0.1:5555 rport tcp:8765 tcp:8765
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -LiveBudget 3 -RuntimeProfile v222
```

手机：设置 → 后端联调 Demo → 填 `http://127.0.0.1:8765` 与当前进程打印的配对令牌 → 选 `Live` → 提交。

## 5. 证据文件

本轮新增（`docs/local-demo/`）：

- `p0-v222-live-app-2026-12-13.jpeg`：Live 调用成功、`AWAITING_CONFIRMATION` 与真实计划卡片
- `p0-v222-live-app-confirmed-2026-12-13.jpeg`：确认后 `SYNC_RETRYABLE`

复用既有 12-07 证据（本轮一并纳入仓库）：

- `p0-v222-live-awaiting-2026-12-07.png`、`p0-v222-live-restored-2026-12-07.jpeg`
- `p0-v222-live-mode-support-2026-12-07.jpeg`、`p0-v222-live-mode-resumed-2026-12-07.jpeg`
- `p0-v222-live-offline-failure-2026-12-07.jpeg`
- `p0-v222-phone-live-e2e-2026-12-07.md`、诊断日志与 terminal capture

说明：12-13 截图中的任务名由自动化输入写入，含拼接文本；状态与计划字段未受影响。对外材料建议优先使用 12-07 的干净截图。

## 6. 成本与未验证项

- 本轮真实调用：App 2 次（1 次超时、1 次成功）＋独立探测 1 次；均为合成数据。历史单次约 1.1k Tokens、19–22 秒。
- 预算在请求受理时扣减，失败不自动重试；继续演示需重启进程。
- HAP 重建与重新安装：**NOT_RUN**。
- 真实手表配对/ACK、生产 Channel C、Android/iOS 等未验证。
