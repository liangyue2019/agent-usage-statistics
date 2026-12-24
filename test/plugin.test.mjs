import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './client-loader.mjs'
import { apply as hostApply } from '../index.js'

const { definition, plugin, test: api } = await loadClient()

test('client plugin registers its module, locale, main panel and sidebar entry', () => {
  assert.equal(definition.id, '@local/dsh-agent-usage-statistics')
  assert.equal(typeof definition.factory, 'function')
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote', 'remote.session', 'layout'])

  const locales = []
  const slots = []
  const effects = []
  const ctx = {
    effect(fn, label) {
      effects.push({ label, dispose: fn() })
      return () => {}
    },
    locale: {
      register(ns, dict) {
        locales.push({ ns, dict })
        return () => {}
      },
      bind() { return key => key },
    },
    slots: {
      inject(_name, callback) { callback() },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    get() { return undefined },
    remote: { session: {} },
    layout: { selectPanel() {} },
  }

  plugin.apply(ctx)

  assert.equal(locales.length, 1)
  assert.equal(locales[0].ns, 'agentUsageStatistics')
  assert.ok(locales[0].dict && locales[0].dict.zh && locales[0].dict.en)
  assert.ok(slots.some(entry => entry.options.name === 'main' && entry.options.key === 'agent-usage-statistics'))
  assert.ok(slots.some(entry => entry.options.name === 'sidebar.panellist' && entry.options.id === 'agent-usage-statistics'))

  for (const effect of effects) {
    if (typeof effect.dispose === 'function') effect.dispose()
  }
})

test('zh and en locales define the same keys', () => {
  assert.deepEqual(Object.keys(api.zh).sort(), Object.keys(api.en).sort())
})

test('host half exports apply', () => {
  assert.equal(typeof hostApply, 'function')
  assert.equal(hostApply(), undefined)
})
