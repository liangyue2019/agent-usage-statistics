# Implementation Plan: 工具失败统计与原因分析

**Branch**: `main` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

在看板的扫描过程里记录工具失败次数、错误码、错误文本、错误分类、最近样本与会话归属；按工具名合并并排序失败工具。用户点击「分析原因」时，按中英文 locale 构造分析提示，通过现有 Session Remote 创建并投递一条新会话消息。

## Technical Context

**Language/Version**: JavaScript（ESM，Node.js 22 测试）；浏览器侧 React 18 + DSH 客户端模块表。

**Primary Dependencies**: 现有 DSH Session Remote、locale、layout/sidebar 插槽；无额外运行时依赖。

**Storage**: 失败统计来自会话事件扫描（内存）；不新增持久化文件。

**Testing**: `node --test`；用模拟工具事件验证 `classifyToolError`、`aggregateTools`、`buildSummary` 和 `buildAnalysisPrompt`。

**Target Platform**: DSH Web GUI 插件。

**Project Type**: 单文件浏览器插件。

**Performance Goals**: 失败样本与错误文本按固定长度截断；分析提示的原始参数上限 2000 字符。

**Constraints**: 分类与聚合必须可离线测试；分析仅在用户操作后创建会话；提示必须明确禁止修改文件或执行修复。

**Scale/Scope**: 看板当前时间范围内所有被扫描的工具失败记录。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- 复用已认证 Session Remote，不在浏览器端直接调用模型：PASS。
- 统计与分类逻辑有离线测试、可重复：PASS（后续需补充分类断言）。
- 只有明确点击「分析原因」才创建会话：PASS。
- 统计口径可解释、失败率与分类一致：PASS（分类口径见 spec 与实现）。
- 中英文提示与 locale 键一致、数据缺失不崩溃：PASS。

## Project Structure

### Documentation (this feature)

```text
specs/002-tool-failure-insights/
├── spec.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
client.js          # 失败统计、错误分类、分析提示、工具失败卡片
index.js           # Host 入口（空实现）
test/              # Node 离线测试
locale/            # 中英文界面资源
README.md          # 统计口径与功能说明
```

**Structure Decision**: 复用现有单仓库插件结构，不新建包；失败分类与聚合保持为纯函数，在 `client.js` 中导出测试钩子供 Node 测试。

## Phase 0 / Phase 1 Design Notes

- 错误分类：`argNoop`（参数校验且新旧相同/空操作）、`argRejected`（参数校验被拒）、`targetMissing`（目标不存在或匹配多个）、`timeout`（超时）、`other`。
- 参数校验识别：错误码 `INVALID_ARGS` / `INVALID_ARGUMENTS`，或错误名 `ToolArgsError`。
- 聚合只保留至少一次失败的工具；排序按失败次数、调用次数、名称。
- 分析提示包含工具名、失败次数/调用次数、失败率、最近失败时间、会话 ID、轮次/步骤、工作目录、错误信息、错误码、分类、原始参数；中英文两套文本。
- 分析提示将错误与参数标为数据，并要求只输出文字建议，不执行修复。

## Complexity Tracking

> 无违反宪法的复杂度。
