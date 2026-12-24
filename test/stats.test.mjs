import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './client-loader.mjs'

const { test: api } = await loadClient()

test('tokenTotal and cacheHitRate handle cache inclusion and missing prompt tokens', () => {
  const stats = { input: 100, output: 25, cacheRead: 100, cacheWrite: 50, events: 1 }
  assert.equal(api.tokenTotal(stats, false), 125)
  assert.equal(api.tokenTotal(stats, true), 275)
  assert.equal(api.tokenTotal({}, true), 0)
  assert.equal(api.cacheHitRate(stats), 100 / 250)
  assert.equal(api.cacheHitRate({ cacheRead: 10 }), 1)
  assert.equal(api.cacheHitRate({}), null)
  assert.equal(api.cacheHitRate(null), null)
})

test('date helpers produce local-date keys', () => {
  assert.equal(api.dateKey(new Date(2026, 0, 2, 23, 59)), '2026-01-02')
  const keys = api.buildDayKeys(3)
  assert.equal(keys.length, 3)
  assert.deepEqual([...keys].sort(), keys)
  assert.equal(new Set(keys).size, 3)
  for (const key of keys) assert.match(key, /^\d{4}-\d{2}-\d{2}$/)
})

test('text helpers collapse or preserve whitespace as documented', () => {
  assert.equal(api.truncateText('  hello \n world  ', 50), 'hello world')
  assert.equal(api.truncateText('abcdefghij', 5), 'abcd…')
  assert.equal(api.truncateRawText('  line1\n  line2  ', 50), 'line1\n  line2')
  assert.equal(api.truncateRawText('abcdefgh', 5), 'abcd…')
  assert.equal(api.messageText([
    { type: 'text', text: '  hello ' },
    { type: 'image' },
    { type: 'text', text: 'world ' },
  ]), 'hello world')
  assert.equal(api.messageText([{ type: 'text', text: 'abcdef' }], 3), 'abc')
  assert.equal(api.messageText('not an array'), '')
})

test('classifyToolError separates argument, target, timeout and other failures', () => {
  assert.equal(api.classifyToolError('INVALID_ARGS', 'edit', 'old text must differ from new'), 'argNoop')
  assert.equal(api.classifyToolError('INVALID_ARGS', 'edit', 'missing path'), 'argRejected')
  assert.equal(api.classifyToolError('INVALID_ARGUMENTS', 'edit', 'old text must differ from new'), 'argNoop')
  assert.equal(api.classifyToolError('INVALID_ARGUMENTS', 'edit', 'missing path'), 'argRejected')
  assert.equal(api.classifyToolError('INVALID_ARGUMENT', 'edit', 'missing path'), 'argRejected')
  assert.equal(api.classifyToolError('invalid_argument', 'edit', 'missing path'), 'argRejected')
  assert.equal(api.classifyToolError('INVALID_ARGUMENT', 'edit', 'old text must differ from new'), 'argNoop')
  assert.equal(api.classifyToolError('', 'ToolArgsError', 'anything'), 'argRejected')
  assert.equal(api.classifyToolError('', 'edit', 'not found: file.txt'), 'targetMissing')
  assert.equal(api.classifyToolError('', 'edit', '未找到目标'), 'targetMissing')
  assert.equal(api.classifyToolError('TIMEOUT', 'bash', 'command failed'), 'timeout')
  assert.equal(api.classifyToolError('', 'bash', 'operation timed out'), 'timeout')
  assert.equal(api.classifyToolError('', 'bash', 'boom'), 'other')
  assert.equal(api.errorKindKey('argNoop'), 'kindArgNoop')
  assert.equal(api.errorKindKey('argRejected'), 'kindArgRejected')
  assert.notEqual(api.errorKindKey('argRejected'), 'kindOther')
  assert.equal(api.errorKindKey('unknown'), 'kindOther')
})

test('classifyTrajectory maps known DSH event types', () => {
  assert.equal(api.classifyTrajectory({ type: 'user/message', data: { source: { kind: 'user' } } }), 'user')
  assert.equal(api.classifyTrajectory({ type: 'user/message', data: { source: { kind: 'system' } } }), 'context')
  assert.equal(api.classifyTrajectory({ type: 'system/message' }), 'context')
  assert.equal(api.classifyTrajectory({ type: 'developer/message' }), 'context')
  assert.equal(api.classifyTrajectory({ type: 'assistant/attempt' }), 'assistant')
  assert.equal(api.classifyTrajectory({ type: 'tool/call' }), 'toolCall')
  assert.equal(api.classifyTrajectory({ type: 'tool/result' }), 'toolResult')
  assert.equal(api.classifyTrajectory({ type: 'compaction/start' }), 'compaction')
  assert.equal(api.classifyTrajectory({ type: 'turn/start' }), 'runtime')
  assert.equal(api.classifyTrajectory({ type: 'session-log' }), 'runtime')
  assert.equal(api.classifyTrajectory({ type: 'custom/thing' }), 'other')
  assert.equal(api.classifyTrajectory(null), 'other')
})

test('summarizeTrajectoryEvent extracts summary and detail without losing tool data', () => {
  const user = api.summarizeTrajectoryEvent({
    type: 'user/message',
    data: { content: [{ type: 'text', text: 'Hi there' }], source: { kind: 'user' } },
  }, new Map())
  assert.equal(user.summary, 'Hi there')
  assert.match(user.detail, /source: user/)

  const assistant = api.summarizeTrajectoryEvent({
    type: 'assistant/message',
    data: {
      message: {
        content: [
          { type: 'text', text: 'Done' },
          { type: 'reasoning', text: 'Because' },
          { type: 'tool-call', name: 'read' },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 },
    },
  }, new Map())
  assert.match(assistant.summary, /Done/)
  assert.match(assistant.summary, /Because/)
  assert.match(assistant.summary, /tools: read/)
  assert.match(assistant.detail, /usage: input 10, output 5, cache read 2, cache write 1/)

  const call = api.summarizeTrajectoryEvent({
    type: 'tool/call',
    data: { name: 'read', arguments: 'line1\n  line2' },
  }, new Map())
  assert.match(call.summary, /^read line1 line2$/)
  assert.match(call.detail, /arguments: line1 line2/)

  const calls = new Map([['c1', { name: 'read', arguments: '{"a":1}' }]])
  const result = api.summarizeTrajectoryEvent({
    type: 'tool/result',
    data: {
      message: { toolCallId: 'c1', content: [{ type: 'text', text: 'err' }], isError: true },
      error: { code: 'E' },
    },
  }, calls)
  assert.equal(result.summary, 'read (error): err')
  assert.match(result.detail, /reason: E/)
  assert.match(result.detail, /arguments: \{"a":1\}/)

  const compaction = api.summarizeTrajectoryEvent({ type: 'compaction/start', data: { x: 1 } }, new Map())
  assert.equal(compaction.summary, 'compaction/start')

  const other = api.summarizeTrajectoryEvent({ type: 'custom', data: { turn: 2, step: 3 } }, new Map())
  assert.equal(other.summary, 'custom · turn 2 · step 3')
})

test('buildSummary aggregates day stats, active sessions, functions, trajectories and peaks', () => {
  const [dayA, dayB] = ['2026-12-23', '2026-12-24']
  const sessions = [
    {
      id: 's1',
      days: {
        [dayA]: { input: 10, output: 5, cacheRead: 4, cacheWrite: 1, events: 2, toolCalls: 2, toolErrors: 1, lastTime: 100 },
        [dayB]: { input: 20, output: 10, cacheRead: 0, cacheWrite: 0, events: 1, toolCalls: 1, toolErrors: 0, lastTime: 200 },
      },
      tools: [
        {
          name: 'read',
          callsByDay: { [dayA]: 2, [dayB]: 1 },
          errorsByDay: { [dayA]: 1, [dayB]: 0 },
          kindsByDay: { [dayA]: { targetMissing: 1 } },
          samplesByDay: { [dayA]: { time: 50, message: 'first' }, [dayB]: { time: 150, message: 'second' } },
        },
        { name: 'write', callsByDay: { [dayA]: 3 }, errorsByDay: {}, kindsByDay: {}, samplesByDay: {} },
      ],
      modelDays: {
        [dayA]: {
          'p/m': { provider: 'p', model: 'm', input: 10, output: 5, cacheRead: 4, cacheWrite: 1, messages: 2 },
          'q/n': { provider: 'q', model: 'n', input: 100, output: 0, cacheRead: 0, cacheWrite: 0, messages: 1 },
        },
      },
    },
    {
      id: 's2',
      days: { [dayB]: { input: 5, output: 1, cacheRead: 1, cacheWrite: 0, events: 1, toolCalls: 0, toolErrors: 0, lastTime: 300 } },
      tools: [
        {
          name: 'read',
          callsByDay: { [dayA]: 1, [dayB]: 1 },
          errorsByDay: { [dayA]: 0, [dayB]: 2 },
          kindsByDay: { [dayB]: { timeout: 2 } },
          samplesByDay: { [dayB]: { time: 250, message: 'third' } },
        },
      ],
      modelDays: {
        [dayA]: { 'p/m': { provider: 'p', model: 'm', input: 1, output: 1, cacheRead: 0, cacheWrite: 0, messages: 1 } },
      },
    },
  ]
  const data = {
    sessions,
    trajectoryDays: {
      [dayA]: { user: 1, runtime: 2 },
      [dayB]: { assistant: 3 },
    },
  }

  const included = api.buildSummary(data, [dayA, dayB], true)
  assert.equal(included.days.length, 2)
  assert.equal(included.days[0].total, 20)
  assert.equal(included.days[1].total, 37)
  assert.equal(included.totals.input, 35)
  assert.equal(included.totals.output, 16)
  assert.equal(included.totals.cacheRead, 5)
  assert.equal(included.totals.cacheWrite, 1)
  assert.equal(included.totals.events, 4)
  assert.equal(included.activeSessions, 2)
  assert.equal(included.functionCount, 2)
  assert.equal(included.affectedCount, 1)
  assert.equal(included.trajectory.user, 1)
  assert.equal(included.trajectory.assistant, 3)
  assert.equal(included.trajectory.runtime, 2)
  assert.equal(included.peak, 37)
  assert.equal(included.average, 29)
  assert.equal(included.tools.length, 1)
  const read = included.tools[0]
  assert.equal(read.name, 'read')
  assert.equal(read.calls, 5)
  assert.equal(read.errors, 3)
  assert.equal(read.sessionIds.size, 2)
  assert.deepEqual({ ...read.kinds }, { targetMissing: 1, timeout: 2 })
  assert.equal(read.latest.time, 250)
  assert.equal(read.latest.message, 'third')

  const excluded = api.buildSummary(data, [dayA, dayB], false)
  assert.equal(excluded.days[0].total, 15)
  assert.equal(excluded.days[1].total, 36)
  assert.equal(excluded.peak, 36)
  assert.equal(excluded.average, 26)
  assert.equal(excluded.totals.cacheRead, 5)
})

test('buildModelRows merges sessions, counts sessions and sorts by total', () => {
  const [dayA, dayB] = ['2026-12-23', '2026-12-24']
  const sessions = [
    {
      id: 's1',
      modelDays: {
        [dayA]: {
          'p/m': { provider: 'p', model: 'm', input: 10, output: 5, cacheRead: 4, cacheWrite: 1, messages: 2 },
          'q/n': { provider: 'q', model: 'n', input: 100, output: 0, cacheRead: 0, cacheWrite: 0, messages: 1 },
        },
      },
    },
    {
      id: 's2',
      modelDays: {
        [dayA]: { 'p/m': { provider: 'p', model: 'm', input: 1, output: 1, cacheRead: 0, cacheWrite: 0, messages: 1 } },
      },
    },
  ]

  const rows = api.buildModelRows(sessions, dayA, true)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].model, 'n')
  assert.equal(rows[0].total, 100)
  assert.equal(rows[1].model, 'm')
  assert.equal(rows[1].input, 11)
  assert.equal(rows[1].output, 6)
  assert.equal(rows[1].messages, 3)
  assert.equal(rows[1].sessionCount, 2)
  assert.equal(rows[1].total, 22)
  assert.deepEqual(api.buildModelRows(sessions, dayB, true), [])

  const withoutCache = api.buildModelRows(sessions, dayA, false)
  assert.equal(withoutCache[0].total, 100)
  assert.equal(withoutCache[1].total, 17)
})

test('latestActiveDay and displayTitle handle fallbacks', () => {
  const keys = ['2026-12-23', '2026-12-24']
  const sessions = [
    { id: 's1', days: { [keys[0]]: { events: 1 } } },
    { id: 's2', days: { [keys[1]]: { events: 0 } } },
  ]
  assert.equal(api.latestActiveDay(sessions, keys), keys[0])
  assert.equal(api.latestActiveDay([], keys), null)

  const t = key => ({ subagent: 'Subagent', unnamed: 'Unnamed', unknownTool: 'Unknown tool' }[key] || key)
  assert.equal(api.displayTitle({ title: 'Title' }, t), 'Title')
  const long = 'x'.repeat(80)
  const fromText = api.displayTitle({ firstUserText: long, id: 'abcdefgh' }, t)
  assert.equal(fromText.length, 56)
  assert.ok(fromText.endsWith('…'))
  assert.equal(api.displayTitle({ id: 'abcdefghijkl', isSubagent: true }, t), 'Subagent · efghijkl')
})

test('buildAnalysisPrompt keeps raw arguments and adapts to locale', () => {
  const latest = {
    sessionId: 's-1',
    messageRaw: 'Error: boom',
    message: 'fallback',
    code: 'INVALID_ARGS',
    kind: 'argRejected',
    arguments: 'line1\n  line2',
    turn: 2,
    step: 3,
  }
  const tool = { name: 'edit', calls: 3, errors: 2, latest }
  const session = { id: 's-1', title: 'My session', cwd: 'C:/work' }
  const tZh = key => ({ numberLocale: 'zh-CN', unknownTool: 'Unknown tool', unnamed: 'Unnamed' }[key] || key)
  const tEn = key => ({ numberLocale: 'en-US', unknownTool: 'Unknown tool', unnamed: 'Unnamed' }[key] || key)

  const zhPrompt = api.buildAnalysisPrompt(tZh, tool, session, '2026-12-24 10:00')
  assert.match(zhPrompt, /你是一个故障分析助手/)
  assert.match(zhPrompt, /工具：edit/)
  assert.match(zhPrompt, /失败次数 \/ 调用次数：2 \/ 3/)
  assert.match(zhPrompt, /失败率：67%/)
  assert.match(zhPrompt, /来源会话：My session/)
  assert.match(zhPrompt, /轮次 \/ 步骤：T2 S3/)
  assert.match(zhPrompt, /调用参数：\nline1\n  line2/)
  assert.match(zhPrompt, /错误码：INVALID_ARGS/)
  assert.ok(zhPrompt.includes(api.zh.kindArgRejected))

  const enPrompt = api.buildAnalysisPrompt(tEn, tool, session, '2026-12-24 10:00')
  assert.match(enPrompt, /You are a failure-analysis assistant/)
  assert.match(enPrompt, /Failures \/ calls: 2 \/ 3/)
  assert.match(enPrompt, /Failure rate: 67%/)
  assert.match(enPrompt, /Arguments:\nline1\n  line2/)
  assert.match(enPrompt, /Error code: INVALID_ARGS/)
  assert.ok(enPrompt.includes(api.en.kindArgRejected))
})

test('mapPool limits concurrency and runs every item', async () => {
  const items = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  const seen = []
  let active = 0
  let peak = 0
  await api.mapPool(items, 3, async (item) => {
    active += 1
    peak = Math.max(peak, active)
    await new Promise(resolve => setTimeout(resolve, 2))
    seen.push(item)
    active -= 1
  })
  assert.equal(peak, 3)
  assert.deepEqual([...seen].sort((a, b) => a - b), items)
})

test('small path and id helpers behave as expected', () => {
  assert.equal(api.baseName('a\\b/c.txt'), 'c.txt')
  assert.equal(api.baseName(''), '')
  assert.equal(api.shortId('abcdefghijkl'), 'efghijkl')
  assert.equal(api.emptyData().sessions.length, 0)
})
