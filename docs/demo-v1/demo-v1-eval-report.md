# Demo V1 Track E 本地评测

2026-12-06，Windows，Node v24.13.0，`codex/workflow-v21`，Git HEAD `8bd265b7f1c93ddb6cb9893b1837d20b356258cb` 加当前工作区。证据等级 E1。

[用例 CSV](demo-v1-eval-seed.csv)保留 Eval2.3 的 E35–E64 原句、情境、期望、标准、禁区和评审备注。原顺序保留，参考标准列改用约定名称。新增 E65–E73，覆盖相同请求的两种可用时间、个人上下文不足/陈旧/更正/冲突、工具空结果/失败，及明示暂停。

## 同输入本地运行

| 运行臂 | 证据模式 | PASS | FAIL | NOT_RUN |
| --- | --- | ---: | ---: | ---: |
| V2.2.2 现有入口 | REPLAY · 冻结 Workflow 路由和合成状态 | 2 | 1 | 0 |
| V2.2.2 现有入口 | RULE · 冻结入口的默认本地 Planner | 0 | 7 | 19 |
| V2.2.2 现有入口 | 无匹配本地入口 | 0 | 0 | 10 |
| Demo V1 本地候选 | RULE · 本地规则、Workflow、个人上下文或 KB 资产 | 29 | 0 | 6 |
| Demo V1 本地候选 | LOCAL · 实际环回 MCP，合成数据 | 3 | 0 | 0 |
| Demo V1 本地候选 | 无 Channel C 入口 | 0 | 0 | 1 |

两臂使用同一条原始请求。恢复测试共用已确认的合成 Task、Step 和 Action，语气测试保留原语言。材料现状、时间预算、个人观察和允许工具范围通过各自支持的接口传入。基线处于默认本地 Planner 模式的 19 案保留了实际返回及状态，缺少同输入的有效冻结模型输出或匹配的上下文入口，因此标 `NOT_RUN`。评审条件、期望行为和参考措辞由评价脚本读取，运行请求只带原句及合成的可见事实。见[逐案结果](demo-v1-eval-results.csv)和[运行轨迹](evidence/eval-local-trace.jsonl)。

E41 的旧路由要求澄清，E45 的旧路由进入默认 Planner、产生未确认新草稿。候选对这两条原句都返回原 Task、Step 和 Action，保留进度。E44、E46、E56、E61–E63 的旧本地入口走到默认 Planner 并新增草稿，候选直接回应后停止。E47 的旧入口在授权开启时进入 `PROPOSED`，同一事件撤权重放后被 G0 阻断，随后 Channel U 仍成功恢复任务。E73 的旧入口实际将待确认草稿置为暂停。上述对比范围为本地默认路径、规则与状态，缺少对应旧版真实生成结果，不能测量 Prompt 或模型改进。

E39/E40 的相同原句分别从已有材料试讲和用便签起步。E65/E66 仅改变可用时间，候选分别建议说开场一句和试讲开场两页。E67/E68/E70 各读取一次受控观察，分别返回 `insufficient`、`stale` 和 `conflict`，提出一个必要问题，回复无观察正文。E69 采用用户修正并避免另读旧记录。E53/E71/E72 的环回服务器各收到一次工具调用，分别得到合成评分项、空结果和运行失败。E52、E55、E56 的工具入口均观察到零调用，三条实际调用均在批准的测试范围内。

## 评分与指标

逐案输出 Person-centeredness、First-step executability、Intervention appropriateness、Clarification necessity、User agency、Personal Context grounding、Knowledge relevance、Conversational naturalness 与 Tool selection correctness。各维度按当案可检验断言通过比例换算为 1–5，1 代表适用断言全失败，5 代表全通过。无适用证据单元格留空。`NOT_RUN` 行可保留已观察的局部断言和分数，报告不会据此给出整体通过或跨臂提升率。公开文本的固定规则检查结合原句复核；此处无盲评或多评审者一致性测试。

CSV 同时记录不必要问题数、未授权工具调用数、无依据个人断言、放大事件的措辞计数、运行耗时、实际工具调用数及非预期状态变化数。语气计数使用用例限定的可识别措辞，分数只受相应断言影响。本地耗时从单次调用开始到返回，包括该调用内的环回耗时，排除合成准备和关闭服务器，无法推断用户开始行动所需的时间。原输出中的 E61 承认打开幻灯片和余力，E62 承认已修正附件和仍尴尬，E63 的轻微吐槽指向耳机，E64 承认紧张并尊重用户选好的结论页动作。

## 未完整验证的用例

| 候选用例 | 已观察与缺口 |
| --- | --- |
| E47 | 现有 Workflow 的 Channel C 回放证据有覆盖。候选单轮仅提供 Channel U 入口。 |
| E55 | 环回工具可用，入口预授权拒绝得到正确回复且零调用。原用例需要工具实际收到受限请求并返回可区分的 `ACCESS_DENIED`，当前本地客户端不提供这种上游状态。 |
| E57–E60 | 实际 KB 见到本地批准条目和适用域过滤。原 Eval2.3 的 K1–K4 合成索引、实际 Planner 注入及平台等价绑定未接入。 |
| E73 | 候选识别出显式暂停、给出停止回应和零新增活动。候选单轮没有挂载待确认草稿，故其草稿状态未验证。 |

## 冻结回归与复跑

从应用仓库根目录执行以下命令。CSV、JSONL 与当前代码同目录生成。Node 测试检查原表字段、并行对照、保存的结果、计数与合成标记泄漏。

```powershell
node docs/demo-v1/demo-v1-eval-seed.mjs
node docs/demo-v1/run-demo-v1-eval.mjs
node --test --test-reporter=tap docs/demo-v1/demo-v1-eval.test.mjs
```

Track E 评测自动化 2/2。冻结 V2.2、V2.2.2 和既有脱敏 Trial 回放共 46/46，含旧版现有本地语义、严格 parser、确认后卡片、撤权和错误合同。Track E 没有启动外部 Provider 或部署工作流。本报告只验证 Node 本地，编译结果和模拟器/真机验证属于应用验收。 评测 TAP（本地验收归档） · 冻结套件 TAP（本地验收归档）
