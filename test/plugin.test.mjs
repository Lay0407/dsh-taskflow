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
