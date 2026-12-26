import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import * as plugin from '../lib/index.js'

test('插件激活：以真实 Cordis Context 加载 apply，服务与工具均可注册', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-plugin-'))
  const ctx = new Context()
  const defs = []
  ctx.provide('tools', { register: (def) => defs.push(def) })
  const fiber = ctx.plugin(plugin, {
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    enableReminderTimer: false,
    autoBriefing: false,
    webPanel: false,
  })

  try {
    await fiber

    assert.equal(defs.length, 13, '应注册 13 个 Agent 工具')
    assert.equal(defs[0].name, 'taskflow_quick_add')

    await ctx.inject(['taskflow'], (injected) => {
      assert.equal(typeof injected.taskflow.createTask, 'function')
      assert.equal(injected.taskflow.timezone, 'Asia/Shanghai')
    })
  } finally {
    await fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('插件激活：向 DSH webServer 注册同源前缀路由，卸载时释放', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-plugin-web-'))
  const ctx = new Context()
  const routes = []
  let disposed = false
  ctx.provide('tools', { register: () => {} })
  ctx.provide('webServer', {
    register: (route) => {
      routes.push(route)
      return () => { disposed = true }
    },
  })
  const fiber = ctx.plugin(plugin, {
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    enableReminderTimer: false,
    autoBriefing: false,
    webPanel: false,
  })

  try {
    await fiber
    for (let i = 0; i < 20 && routes.length === 0; i++) await new Promise((r) => setTimeout(r, 10))

    assert.equal(routes.length, 1, '应注册一条同源路由')
    assert.equal(routes[0].kind, 'prefix')
    assert.equal(routes[0].path, '/__taskflow')
    assert.equal(routes[0].auth, 'required')
    assert.equal(typeof routes[0].handler, 'function')
  } finally {
    await fiber.dispose()
    assert.equal(disposed, true, '卸载插件应释放已注册路由')
    rmSync(dir, { recursive: true, force: true })
  }
})
