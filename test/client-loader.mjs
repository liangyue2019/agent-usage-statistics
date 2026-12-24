/**
 * Load the browser plugin entry in Node without a browser or React DOM.
 * client.js registers itself through window.__ModuleLoader__; the test hook
 * exposes pure helpers only when __DSH_AGENT_USAGE_STATISTICS_TEST__ is true.
 */
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
let loaded

export async function loadClient() {
  if (loaded) return loaded

  let definition
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window')
  const previousWindow = globalThis.window
  const hadFlag = Object.prototype.hasOwnProperty.call(globalThis, '__DSH_AGENT_USAGE_STATISTICS_TEST__')
  const previousFlag = globalThis.__DSH_AGENT_USAGE_STATISTICS_TEST__

  globalThis.window = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
  }
  globalThis.__DSH_AGENT_USAGE_STATISTICS_TEST__ = true
  try {
    await import(pathToFileURL(join(root, 'client.js')).href)
    if (!definition) throw new Error('client.js did not call window.__ModuleLoader__.load')

    const React = {
      createElement: () => null,
      useEffect() {},
      useMemo(factory) { return factory() },
      useRef(value) { return { current: value } },
      useState(value) { return [value, () => {}] },
      useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
    }
    const plugin = definition.factory((name) => {
      if (name === 'react') return React
      throw new Error(`unexpected host module: ${name}`)
    })
    if (!plugin || typeof plugin.apply !== 'function' || !Array.isArray(plugin.inject)) {
      throw new Error('client.js factory did not return a valid plugin')
    }
    if (!plugin.__test) throw new Error('test hooks were not exposed by client.js')

    loaded = { definition, plugin, React, test: plugin.__test }
    return loaded
  } finally {
    if (hadWindow) globalThis.window = previousWindow
    else delete globalThis.window
    if (hadFlag) globalThis.__DSH_AGENT_USAGE_STATISTICS_TEST__ = previousFlag
    else delete globalThis.__DSH_AGENT_USAGE_STATISTICS_TEST__
  }
}
