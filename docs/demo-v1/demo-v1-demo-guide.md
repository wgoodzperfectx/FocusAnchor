# Demo V1 演示指南

工作目录为 HarmonyOS App 仓库中的 docs/demo-v1。用 Node 24 执行下面命令。每个命令在独立进程内使用合成数据。所有确认写入保留在本次内存中。现场展示可逐个执行并对照 JSON 字段。

## A · 低负担第一步与 FirstStepCard

运行 `node run-demo.mjs A`。展示一条带结束点的建议、严格契约和 AWAITING_CONFIRMATION。确认前 Task、Action 和 outbox 均为零。

在观众确认后执行 `node run-demo.mjs A --confirm-step`。这一轮独立重放在本地 Workflow 中确认并生成 FirstStepCard。设备回执模拟离线，卡片不是手机或手表送达证明。

## B · 使用有授权的上下文与只读课程资源

运行 `node run-demo.mjs B`。展示三条不同日期的晚上起步记录，说明资料访问范围。没有许可时零工具调用。观众同意后执行 `node run-demo.mjs B --permit-tool`。回环 HTTP 的唯一工具查询合成数据结构作业入口。展示实际资源 ID、工具执行计数和一条可立即开始的建议。

需要展示确认后的卡片时执行 `node run-demo.mjs B --permit-tool --confirm-step`。这会另起独立进程并再次读合成资源。课程资源无真实私人账号或文件链接。本地 Demo 不调用 App 打开资源，现役手机能力单列。

## C · 休息时自然结束

运行 `node run-demo.mjs C`。展示一句回应，没有任务、卡片或工具调用。

## 核验

A、B、C 的实际输出位于 evidence。演示中称规划和分流为 RULE，称 MCP 为 LOCAL，称数据为 SYNTHETIC_CONTEXT。既有 12 月 1 日手机 Live E2E 可另作历史产品证据。本轮 V2.3 的 AgentArts 推理、平台 KB 和设备展示没有运行。
