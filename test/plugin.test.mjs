import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

test('插件激活：向 systemPrompt 注册主动捕捉引导，卸载时释放', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-plugin-prompt-'))
  const ctx = new Context()
  const sections = []
  let disposed = false
  ctx.provide('tools', { register: () => {} })
  ctx.provide('systemPrompt', {
    section: (section) => {
      sections.push(section)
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
    for (let i = 0; i < 20 && sections.length === 0; i++) await new Promise((r) => setTimeout(r, 10))

    assert.equal(sections.length, 1, '应注册一条系统提示词引导段')
    assert.equal(sections[0].name, 'taskflow:guidance')
    assert.equal(sections[0].order, 150)
    assert.match(sections[0].text, /taskflow_quick_add/)
    assert.match(sections[0].text, /立即调用/)
    assert.match(sections[0].text, /不要反问/)
  } finally {
    await fiber.dispose()
    assert.equal(disposed, true, '卸载插件应释放已注册的引导段')
    rmSync(dir, { recursive: true, force: true })
  }
})

test('插件激活：promptGuidance=false 时不注册系统提示词引导', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-plugin-noprompt-'))
  const ctx = new Context()
  const sections = []
  ctx.provide('tools', { register: () => {} })
  ctx.provide('systemPrompt', { section: (section) => { sections.push(section); return () => {} } })
  const fiber = ctx.plugin(plugin, {
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    enableReminderTimer: false,
    autoBriefing: false,
    webPanel: false,
    promptGuidance: false,
  })

  try {
    await fiber
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(sections.length, 0)
  } finally {
    await fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('命名统一：插件标题、客户端侧栏入口均为「任务流 / TaskFlow」', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /zh: \{ panel: '任务流' \}/)
  assert.match(client, /en: \{ panel: 'TaskFlow' \}/)
  assert.doesNotMatch(client, /panel: '待办'/)
  assert.match(client, /title: '任务流'/)
  const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  assert.equal(zh.meta.title, '任务流')
  assert.equal(en.meta.title, 'TaskFlow')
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

test('DSH 0.4 契约：宿主 settings 服务无 installSection 时插件仍正常激活', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-plugin-settings-'))
  const ctx = new Context()
  const defs = []
  const sections = []
  ctx.provide('tools', { register: (def) => defs.push(def) })
  ctx.provide('settings', { describe: () => [], configure: () => () => {} })
  ctx.provide('systemPrompt', { section: (s) => { sections.push(s); return () => {} } })
  const fiber = ctx.plugin(plugin, {
    dataDir: dir,
    enableReminderTimer: false,
    webPanel: false,
    promptGuidance: true,
  })

  try {
    await fiber
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(defs.length, 13)
    assert.equal(sections.length, 1)
    assert.equal(sections[0].name, 'taskflow:guidance')
  } finally {
    await fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
