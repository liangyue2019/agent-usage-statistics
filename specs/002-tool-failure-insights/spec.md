# Feature Specification: 工具失败统计与原因分析

**Feature Branch**: `main`（基线已实现）

**Created**: 2026-12-24

**Status**: Implemented baseline

**Input**: 为调用统计看板提供失败工具调用汇总、按失败原因分组，并通过「分析原因」创建分析会话。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 查看失败工具调用 (Priority: P1)

用户查看所选范围内工具调用的失败汇总：函数名、调用次数、失败率、错误码、最近一次错误文本和受影响会话。

**Why this priority**: 失败工具是排查 Agent 运行问题的主要入口。

**Independent Test**: 构造多个会话的 `toolsByDay` 数据，调用 `aggregateTools` 和 `buildSummary`，核对合并、过滤与排序。

**Acceptance Scenarios**:

1. **Given** 同一工具在多个会话和日期中失败，**When** 汇总，**Then** 调用次数和失败次数合并，只保留至少一次失败的工具。
2. **Given** 多个工具失败次数不同，**When** 排序，**Then** 按失败次数降序、调用次数降序、名称升序。
3. **Given** 某工具的最近失败样本，**When** 汇总，**Then** 取时间最新的样本作为最近一次错误。

### User Story 2 - 按失败原因分组和筛选 (Priority: P2)

用户查看失败按原因分类（参数校验空操作、参数校验被拒、目标缺失、超时、其他），并按原因过滤。

**Why this priority**: 区分用户输入错误、目标缺失和超时等不同修复方向。

**Independent Test**: 调用 `classifyToolError` 和 `errorKindKey`，验证错误码/错误名/错误文本的归类结果。

**Acceptance Scenarios**:

1. **Given** 错误码为 `INVALID_ARGS` 或 `INVALID_ARGUMENTS`，**When** 分类，**Then** 归入参数校验类；错误文本表示新旧相同或空操作时时归为 `argNoop`，否则为 `argRejected`。
2. **Given** 错误名称为 `ToolArgsError`，**When** 分类，**Then** 同样归入参数校验类。
3. **Given** 错误文本表示目标未找到、不存在或匹配到多个目标，**When** 分类，**Then** 归为 `targetMissing`。
4. **Given** 错误码或文本表示超时，**When** 分类，**Then** 归为 `timeout`；其余归为 `other`。

### User Story 3 - 从失败样本发起原因分析 (Priority: P3)

用户点击「分析原因」时，插件携带工具名、失败/调用次数、失败率、最近失败时间、会话、错误码、分类和截断后的原始参数创建新会话并发送分析提示。

**Why this priority**: 把统计结果转化为可操作的排查建议，但分析只产生文字建议。

**Independent Test**: 调用 `buildAnalysisPrompt`，验证中英文提示内容和参数截断方式。

**Acceptance Scenarios**:

1. **Given** 一个失败工具和会话，**When** 构造分析提示，**Then** 中包含工具名、失败/调用次数、失败率、错误信息、错误码、分类和最近失败会话。
2. **Given** 原始参数包含换行和缩进，**When** 写入提示，**Then** 保留原始空白结构，只做长度截断。
3. **Given** 未显式指定动作，**When** 点击分析，**Then** 仅在用户操作后创建新会话并发送提示；分析提示不直接修改文件或执行修复。

### Edge Cases

- 未知或为空错误码/错误名称/错误文本时归为 `other`。
- 没有失败样本时只显示已有调用统计，不显示失败分析卡片。
- 当前会话缺失时分析提示仍使用工具名与最近样本，不崩溃；无法获取 cwd 时显示占位符。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 系统 MUST 汇总所选范围内失败的工具调用，包含调用次数、失败次数、失败率、错误分类、最近错误样本和受影响会话数。
- **FR-002**: 系统 MUST 识别参数校验错误（`INVALID_ARGS`、`INVALID_ARGUMENTS`、`ToolArgsError`）并与目标缺失、超时、其他区分。
- **FR-003**: 系统 MUST 按错误原因提供筛选和标签展示，并保持中英文文案一致。
- **FR-004**: 系统 MUST 在用户明确点击「分析原因」后才创建会话并发送分析提示。
- **FR-005**: 分析提示 MUST 保留最近调用参数的换行/缩进结构（仅截断），并要求 Agent 只给文字建议、不修改文件、不执行修复。
- **FR-006**: 分析提示 MUST 同时提供中文和英文版本，按 locale 选择。
- **FR-007**: 工具失败的计算口径 MUST 与看板中显示的失败次数、失败率和最近错误一致。

### Key Entities

- **工具失败汇总**：工具名、调用次数、失败次数、失败率、受影响会话、分类计数和最近样本。
- **工具失败样本**：调用参数、错误码、错误名称/消息、会话、时间、轮次与步骤。
- **失败分类**：`argNoop`、`argRejected`、`targetMissing`、`timeout`、`other`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 看板能显示失败工具排名、失败率、错误原因分布和最近错误文本。
- **SC-002**: 对同一错误码和错误文本，分类结果稳定且与界面标签一致（由测试验证）。
- **SC-003**: 点击「分析原因」只为用户操作创建新会话，提示中的参数结构保留且不会触发自动修复。

## Assumptions

- 失败分析建议仅用于辅助定位；真正修改代码需要用户另行发起修复流程。
- 分析提示中的原始参数会按长度截断并作为数据处理；提示内容会进入会话记录。
- 扫描窗口、页数上限和失败情况沿用看板的时间范围与读取限制。
