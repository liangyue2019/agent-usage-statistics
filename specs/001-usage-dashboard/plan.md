# Implementation Plan: 调用统计看板

**Branch**: `main` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

浏览器侧插件读取已认证的 DSH 会话历史，按本地日期汇总最近 7 / 14 / 30 天的 token 用量、活跃会话、工具调用、模型用量和轨迹事件，并在单一面板中提供时间范围、含缓存口径、视图切换和轨迹明细分页。

## Technical Context

**Language/Version**: JavaScript（ESM，Node.js 22 测试）；浏览器侧 React 18 由 DSH 宿主提供。

**Primary Dependencies**: DSH 客户端模块表（React、locale、session remote、layout/sidebar 插槽）；无额外运行时依赖。

**Storage**: 仅内存状态与 `localStorage` 形式的会话视图偏好；不保存会话历史副本。

**Testing**: `node --test`，使用模拟的会话数据验证统计与格式化函数，以及用模拟 React/ModuleLoader 验证插件加载。

**Target Platform**: DSH Web GUI 插件。

**Project Type**: 单文件浏览器插件（`client.js`）加空 Host 入口（`index.js`）。

**Performance Goals**: 看板读取受最近 30 天窗口、会话 40 页、每页 240 条消息约束；并发读取池上限为 3。

**Constraints**: 所有统计必须离线可测；扫描只读；不自动发起模型请求。

**Scale/Scope**: 最近 30 天有活动的会话；单个看板会话统计页面。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- 复用已认证 Session Remote，不新建数据接口：PASS。
- 统计逻辑与 UI 分离并有离线测试：PASS。
- 打开/刷新只读，只有「分析原因」创建会话：PASS（分析路径在 002 规格中）。
- 统计口径明确：PASS（见 spec 的 FR 与验收场景）。
- 中英文 locale 一致、失败可见：PASS（locale 键一致测试与 Warning/Error 卡片）。

## Project Structure

### Documentation (this feature)

```text
specs/001-usage-dashboard/
├── spec.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
client.js          # 看板组件、统计函数、DSH 插槽注册
index.js           # Host 入口（空实现）
test/              # Node 离线测试
locale/            # 中英文界面资源
README.md          # 功能说明与统计口径
```

**Structure Decision**: 项目是单仓库 DSH Web 插件，不引入独立前端构建或多包结构；统计纯函数保留在 `client.js` 内，并通过测试钩子在 Node 中直接验证。

## Phase 0 / Phase 1 Design Notes

- 时间范围以浏览器本地日期为单位，范围为 7 / 14 / 30 天。
- 日统计字段：input、output、cacheRead、cacheWrite、events、toolCalls、toolErrors、lastTime。
- 缓存命中率 = cacheRead / (input + cacheRead + cacheWrite)；没有 prompt token 时无值。
- 活跃会话按 session id 去重；模型行按 provider + model 合并。
- 轨迹事件分为 user、context、assistant、toolCall、toolResult、compaction、runtime、other，明细默认每页 12 条。
- 不把统计结果写回会话，不改变已扫描的会话记录。

## Complexity Tracking

> 无违反宪法的复杂度。
