# Demo V1 知识库治理报告

核对日期为 2026-12-06。本轮由项目负责人批准最新版包内 37 条既有知识条目的本地 Demo V1 审核。[本地批准覆盖表](./knowledge-approval-overlay.json)记录 `approved_local_demo_v1`，并逐条保留原始 ID、相对路径、SHA-256、审核状态、证据状态和版本。源包仍记录 10 条 `draft` 和 27 条 `needs_source_verification`，证据状态仍有 26 条待核、10 条部分支持和 1 条仅核验摘要。来源核验、生产发布和访问授权各自保留原状态。

## 源包和索引核验

| 检查 | 本轮结果 |
| --- | --- |
| ZIP CRC | 112 个成员，包括 110 个文件和 2 个目录。CRC 检查通过。 |
| 文件清单 | `FILE_MANIFEST.tsv` 的 108 个文件大小和 SHA-256 一致。 |
| SHA-256 清单 | `SHA256SUMS.txt` 的 109 个文件 SHA-256 一致。 |
| 来源路径清单 | `SOURCE_PATH_MAP.tsv` 的 28 个来源文件路径和 SHA-256 一致。 |
| 原活动索引 | 24 个唯一 ID，全部位于 `runtime-kb/`。路径、域、审核状态和证据状态与规范元数据一致。 |
| 本地检索范围 | FA09 7 条、FA10 3 条、Profile Tone 3 条。其余 11 条活动索引条目保留源分类，Demo V1 普通检索关闭。 |
| 非活动知识 | 治理 5 条、研究储备 8 条，仅记录批准和来源。另有范围排除 7 条，源包只列冻结来源路径。 |

归档 SHA-256 为 `c047e30de074f97b99400b4deab4c580b31dbeb066691fc01c6716441f358ace`。ZIP 中文路径按 GBK 读取后与清单核对。运行时读取精简覆盖表，PDF 和候选正文保存在原归档内。源归档（本地验收归档）

## 审核和来源缺口

- `FA10-S02` 和 `FA10-S03` 仅存在于 `research-reserve/`，分别关联未来的 Task Store 进度快照和读取提示。当前 FA10 使用 `FA10-S01/S04/S05`。C03_01 仍是独立 G0 候选，P03_01 仍为范围排除，兼容迁移保持 `migration_approved: false`。本地普通检索限于 09、10、05 域。
- `FA09-S07` 的一段正文归因 WHO，规范元数据与相邻溯源段归因 CCI。覆盖表按规范块登记 CCI 并保留证据限制。两段引用措辞的一致性仍待条目作者核对。
- `FA09-S06` 保留已更正 DOI 及书目信息核验状态，全文和效应量仍待核。`FA10-S01` 只保留摘要级依据，三栏结构、时间戳和持久化归产品设计。`FA10-S04` 是内部产品规则，外部来源 URL 为 `not_applicable`。
- `FA10-S05` 所引用的 `resume-focus-task` 未随压缩包提供。本地项目意图规格有 `history_unavailable → needs_clarification` 并要求询问用户记得的内容。源卡另要求拒绝恢复或澄清后停止。真实平台错误路径仍待验证。项目意图规格（本地验收归档）
- Profile Tone 三条卡的规范元数据都有 URL，`source_title` 缺失。覆盖表以 `null` 表示缺失，源卡历史 Front Matter 保持原样。语气、支持方式和任务辅助偏好均以用户显式选择为来源。
- 源包静态报告记录 4 个稳定 URL 缺口，分别是 `ehr_ai_clinical_data_minimization_003`、`privacy_confidentiality_exception_human_review_003`、`privacy_ai_tool_predeployment_checklist_002` 与 `ehr_adhd_ehr_boundary_001`。这四条均位于非活动区。
- `SOURCE_PATH_MAP.tsv` 表头使用字面反引号加 t 标示列分隔，28 行数据使用实际制表符。核验使用数据行的路径和哈希。

归档、原始元数据与文件来源核验属于 E0。本地适配器的自动化测试属于 E1。HarmonyOS 编译、模拟器、真机、云平台检索与 60 条源包离线评测规格未在本轨执行。[检索验证报告](./knowledge-retrieval-report.md)
