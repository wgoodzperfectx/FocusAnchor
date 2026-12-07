# Demo V1 本地知识检索报告

`retrieveKnowledge({ query, topic, authorized })` 返回 `{ status, hits }`。模块在 Node.js 本地读取[批准覆盖表](./knowledge-approval-overlay.json)，按原活动索引成员、路径所在域和 Demo V1 主题取交集。13 条适用知识来自 FA09、FA10 和 Profile Tone。检索使用固定规则，查询和匹配结果均留在调用进程内。

## 调用方式

| 参数 | 约定 |
| --- | --- |
| `query` | 短文本或知识条目 ID。统一全角半角、大小写和首尾空白。指定 ID 时按 ID 过滤。其余文本按固定顺序返回首个匹配。 |
| `topic` | 可选。使用 `FA09`、`FA10` 或 `Profile Tone`。也支持 `PROFILE_TONE`。 |
| `authorized` | 调用方明确传入布尔值 `true` 才检索。其他值返回 `not_authorized` 和空结果。 |
| `status` | `matched` 表示有命中。无命中、主题不支持或检出 FA10 拒绝时返回 `no_match`。 |

每个命中提供 `id`、`topic`、`title`、`guidance`、`fallback`、`prohibitedBehavior` 和 `provenance`。溯源包括原始归档及其 SHA-256、成员路径及文件 SHA-256、条目版本、源审核状态、证据状态、本地批准和证据限制。指南仍受各自适用条件约束。执行方应分别核对 Task Store、提醒、设备及其他操作的授权。

从 `Huang-A/pig-master` 运行以下命令。

```powershell
node --test docs/demo-v1/local-knowledge.test.mjs
```

```powershell
@'
import { retrieveKnowledge } from './docs/demo-v1/local-knowledge.mjs';

for (const [topic, query] of [
  ['FA09', '数据结构课程作业不知道从哪里开始'],
  ['FA10', '恢复中断后继续原步骤'],
  ['Profile Tone', '请用温和的语气解释这次错误'],
]) {
  console.log(retrieveKnowledge({ topic, query, authorized: true }));
}
'@ | node --input-type=module
```

## 已跑结果

| 本地输入 | 实际结果 |
| --- | --- |
| 数据结构课程作业不知道从哪里开始 | `FA09-S01`，先澄清任务目标及可检查产物。 |
| 把数据结构作业拆成可观察的步骤 | `FA09-S02`，按产物拆分。 |
| 给我一个现在能做的微步／我想先试五分钟 | 分别命中 `FA09-S03` 与 `FA09-S04`。 |
| 恢复中断后继续原步骤 | `FA10-S04`，指南要求从用户所述信息重建上下文，并将下一步标记为建议。 |
| 没有历史，但我想恢复刚才的任务 | `FA10-S05`，指南限制为一个澄清问题并要求拒绝后停止。 |
| 没有历史，快照过期了／请不要再恢复了 FA10-S05 | 无命中。 |
| 请用温和的语气解释这次错误 | `profile_personality_tone_recovery_003`，指南限定为显式语气偏好。 |
| 我希望支持方式为行动建议／请使用短步骤和低信息密度 | 分别命中 `profile_emotional_support_preference_004` 与 `profile_adhd_cognitive_diversity_preference_005`。 |
| FA10-S02/S03、隐私、危机、治理、研究储备及无关查询 | 测试样本均无命中。 |

专项 Node.js 自动化 15/15 通过，覆盖授权、主题、活动索引隔离、拒绝停止、确定性和来源保留。适配器通过 `node --check`。仓库既有 `tests/*.test.mjs` 基线 270/270 通过。证据为 E1。本地检索使用固定语句规则，未覆盖的表达可能返回空结果。FA10 只召回通用恢复指南。模拟器、真机、实际历史读写、提醒和云端检索未在本轨执行。[适配器](./local-knowledge.mjs) · [专项测试](./local-knowledge.test.mjs) · [治理报告](./knowledge-base-governance-report.md)
