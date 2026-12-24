# Feature Specification: 调用统计看板

**Feature Branch**: `main`（基线已实现）

**Created**: 2026-12-24

**Status**: Implemented baseline

**Input**: 为 DSH Web GUI 提供跨会话的 Agent token 使用、轨迹构成和活跃会话统计。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 查看每日 token 用量 (Priority: P1)

用户打开「调用统计」面板，选择最近 7、14 或 30 天，查看每日 token 用量和所选日期的缓存命中率；可切换是否把缓存读写计入总量。

**Why this priority**: 这是看板的核心数据，用户打开面板首先看整体用量。

**Independent Test**: 构造包含多天、多会话的会话数据，调用 `buildSummary` 与 `buildModelRows`，核对每日总量、缓存命中率、峰值和统计汇总。

**Acceptance Scenarios**:

1. **Given** 多个会话在时间范围内有用量，**When** 生成统计，**Then** 每日总量等于各会话当日 input + output（以及启用时的 cacheRead + cacheWrite）。
2. **Given** 选中某一天，**When** 查看该日汇总，**Then** 缓存命中率按 `cacheRead / (input + cacheRead + cacheWrite)` 计算，无 prompt token 时显示空值样式。
3. **Given** 切换「含缓存」开关，**When** 重新计算，**Then** 只改变总量口径，不改变原始输入/输出/缓存字段。

### User Story 2 - 查看活跃会话与模型用量 (Priority: P2)

用户查看所选范围内的活跃会话及其 token、缓存命中率、工具调用/失败次数；可切换为按模型汇总。

**Why this priority**: 帮助定位用量来源和模型分布。

**Independent Test**: 构造多会话、多模型数据，验证活跃会话数、工具函数计数、模型行合并和排序。

**Acceptance Scenarios**:

1. **Given** 范围内的会话有活动事件，**When** 构建汇总，**Then** 活跃会话数按会话去重。
2. **Given** 多个会话使用同一 provider/model，**When** 查看模型用量，**Then** 合并为一行并按总量、消息数排序，sessionCount 不重复。
3. **Given** 某个日期没有模型记录，**When** 查看该日模型用量，**Then** 返回空列表而不是报错。

### User Story 3 - 查看轨迹构成与明细 (Priority: P3)

用户按事件类型查看轨迹构成，并查看某类事件的明细分页。

**Why this priority**: 提供排查与理解 Agent 行为的辅助视角。

**Independent Test**: 构造不同 DSH 事件类型，验证分类、摘要和分页数据。

**Acceptance Scenarios**:

1. **Given** 系统事件、用户消息、助手消息、工具调用和工具结果混在一起，**When** 分类统计，**Then** 每类事件归入对应分类且总数与输入一致。
2. **Given** 工具结果引用了工具调用，**When** 生成明细摘要，**Then** 摘要显示对应工具名和状态。
3. **Given** 某类记录超过一页，**When** 翻页，**Then** 只显示当前页记录并报告总页数。

### Edge Cases

- 没有历史会话或所选范围没有活动时显示空态，不抛错。
- 单个会话超过扫描页数上限或读取失败时保留已收集统计并显示警告。
- 解析不出 token 用量或 provider/model 时归入未知项，不显示 `undefined`。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 系统 MUST 支持 7 / 14 / 30 天时间范围，并按浏览器本地日期归属会话活动。
- **FR-002**: 系统 MUST 按日汇总 input、output、cacheRead、cacheWrite、事件数、工具调用与失败数，并提供含缓存和不含缓存的总量。
- **FR-003**: 系统 MUST 按会话去重计算活跃会话数，按 tool 名合并工具调用和失败数据。
- **FR-004**: 系统 MUST 按 provider + model 合并模型用量，并统计消息数与会话数。
- **FR-005**: 系统 MUST 对 DSH 轨迹事件分类并生成摘要、详情与分页记录。
- **FR-006**: 系统 MUST 在中英文 locale 下提供一致的面板文案。
- **FR-007**: 系统 MUST 在数据读取或解析失败时显示可见警告并保留已收集的数据。

### Key Entities

- **会话用量记录**：单个 DSH 会话按日保存的 token、事件、工具调用与失败统计。
- **模型用量记录**：按 provider/model 聚合的 token、消息数和会话数。
- **轨迹事件**：具有类型、轮次/步骤、摘要与详情的会话事件。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 用户可以在一次面板交互中切换时间范围、缓存口径、会话/模型视图和轨迹分类。
- **SC-002**: 对同一组会话数据，每日总量、缓存命中率和活跃会话数与底层记录一致（由统计函数测试验证）。
- **SC-003**: 空数据、读取失败或截断场景下页面仍可用并显示可见提示。

## Assumptions

- 数据来自现有已认证的 Session Remote，不额外保存会话数据。
- 统计口径由浏览器本地时间和用户所选时间范围决定。
- 轨迹明细只保留最近 30 天扫描窗口内可获取的记录；每页默认 12 条，会话最多 40 页。
