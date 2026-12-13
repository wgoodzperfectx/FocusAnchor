# Live E2E 预算调整与截图（2026-12-13）

原实现每个后端进程只允许 **1 次** live 调用，且在发出请求前就扣减预算；任何一次失败（令牌错误、超时、401）都会让该进程永久返回 `LIVE_NOT_ENABLED`，无法继续演示。本轮改为**显式可配置预算**，默认行为仍是关闭。

## 1. 代码变更

| 文件 | 变更 |
|---|---|
| `scripts/focusanchor-demo-server.mjs` | 新增 `liveBudget`（0–10，整数）；每次成功受理的 live 请求递减；`/health` 返回 `liveRemaining`；CLI 支持 `--live-budget N`；保留 `--allow-live-once` 作为 1 次别名；两者同时给出时拒绝启动 |
| `scripts/start-channel-u-protected.ps1` | 新增 `-LiveBudget <0..10>`；与 `-Preflight` 互斥；保留 `-AllowLiveOnce` |
| `tests/focusanchor-demo-server.test.mjs` | 保留"预算 1 第二次被拒"用例；新增"预算 3 前三次成功、第四次 403、无自动重试"及非法/冲突配置用例 |

本地验证：`node --test tests/focusanchor-demo-server.test.mjs`，**8/8 通过**（8 个用例）。

## 2. 运行顺序（先本地后云端）

```powershell
# 0) 零网络预检
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -Preflight -RuntimeProfile v222

# 1) 先跑 Replay，确认手机→后端→工作流整条本地链路
node scripts/focusanchor-demo-server.mjs

# 2) 用当前真实序列号做端口转发（本轮实测为 127.0.0.1:5555，不是历史文档的 5567）
& 'D:/Tools/DevEco26/DevEco Studio/sdk/default/openharmony/toolchains/hdc.exe' list targets
& 'D:/Tools/DevEco26/DevEco Studio/sdk/default/openharmony/toolchains/hdc.exe' -t 127.0.0.1:5555 rport tcp:8765 tcp:8765

# 3) Replay 通过后，停掉上一步进程，再开 live 预算（示例 3 次）
powershell -NoProfile -File scripts/start-channel-u-protected.ps1 -LiveBudget 3 -RuntimeProfile v222
```

手机上：任务页 → 主动求助 → 选择 `live` → 填 `http://127.0.0.1:8765` 与当前进程打印的配对令牌 → 提交合成任务。

## 3. 复用已有截图

12-07 的真实 Live 证据已在仓库中，无需重拍即可引用：

- `docs/local-demo/p0-v222-live-awaiting-2026-12-07.png`：规划建议·尚未确认
- `docs/local-demo/p0-v222-live-restored-2026-12-07.jpeg`：强停重启后同一 Action
- `docs/local-demo/p0-v222-live-mode-support-2026-12-07.jpeg`：支持分支
- `docs/local-demo/p0-v222-live-mode-resumed-2026-12-07.jpeg`：恢复既有行动
- `docs/local-demo/p0-v222-live-offline-failure-2026-12-07.jpeg`：断线安全失败

本轮若重跑，只需补 3 张：手机待确认卡片（含 `Planner: live`）、接受后任务、终端 `http_headers 200` 与 `terminal_validated`。

## 4. 成本与安全

- 历史单次约 22 秒、约 1.1k Tokens；12-06 三次调用共约 3342 Tokens。预算 3 属同一量级，仍非零成本。
- 预算在请求受理时扣减，失败不自动重试；需要继续演示时必须重启进程。
- 未经项目负责人确认，不把预算提高到 3 以上，也不并发请求。

## 5. 未验证项

- 本轮未重新发起真实云调用；截图与耗时仍引用 12-07 记录。
- 真实手机手表配对、真实 ACK 与生产 Channel C 仍未验证。
