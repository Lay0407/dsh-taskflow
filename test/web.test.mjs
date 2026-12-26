import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer, request } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import { startWebUi, createWebPanelHandler, PANEL_MOUNT } from '../lib/web.js'
import { resolveConfig } from '../lib/config.js'
import { TaskFlowService } from '../lib/store.js'

test('Web 面板：静态页面、快速添加、完成与清单接口', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-web-'))
  const ui = await startWebUi({ port: 0, config: { dataDir: dir, timezone: 'Asia/Shanghai' } })
  const req = async (p, method = 'GET', body) => {
    const r = await fetch(ui.url + p, {
      method, headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: r.status, json: await r.json() }
  }
  try {
    const page = await fetch(ui.url + '/')
    assert.equal(page.status, 200)
    const pageHtml = await page.text()
    assert.match(pageHtml, /任务流/)
    assert.match(pageHtml, /日历/)
    assert.match(pageHtml, /开始专注/)
    assert.match(pageHtml, /id="focus-modal"/)
    // 日历：宽容器、日期行含 +N，整格可点（点任务条时同时选中当天）
    assert.match(pageHtml, /content-inner wide/)
    assert.match(pageHtml, /class="cal-dayhead"/)
    assert.match(pageHtml, /const CHIP_MAX = 3/)
    assert.match(pageHtml, /dayCell\.contains\(chip\)/)

    const init = await req('/api/bootstrap')
    assert.equal(init.json.ok, true)
    assert.equal(init.json.data.projects[0].id, 'inbox')

    const added = await req('/api/quick-add', 'POST', { text: '明天下午3点 高优先级 交周报 #工作' })
    assert.equal(added.json.ok, true)
    assert.equal(added.json.data.task.title, '交周报')
    assert.equal(added.json.data.task.priority, 3)
    assert.deepEqual(added.json.data.task.tags, ['工作'])

    const id = added.json.data.task.id
    const focus = await req('/api/focus/start', 'POST', { taskId: id, plannedMinutes: 15 })
    assert.equal(focus.json.ok, true)
    assert.equal(focus.json.data.plannedMinutes, 15)
    assert.equal(focus.json.data.taskId, id)
    const focusEnd = await req('/api/focus/finish', 'POST', { interrupted: false })
    assert.equal(focusEnd.json.ok, true)
    assert.equal(focusEnd.json.data.interrupted, false)
    assert.ok(focusEnd.json.data.actualMinutes >= 1)

    const done = await req(`/api/tasks/${id}/complete`, 'POST')
    assert.equal(done.json.ok, true)
    assert.equal(done.json.data.task.status, 'completed')
    assert.equal(done.json.data.task.completedPomodoros, 1)

    const bootAfter = await req('/api/bootstrap')
    assert.equal(bootAfter.json.data.pomodoroMinutes, 25)
    assert.equal(typeof bootAfter.json.data.briefing.focusMinutesToday, 'number')
    assert.ok(bootAfter.json.data.focusSessions.length >= 1)
    assert.equal(bootAfter.json.data.focusSessions[0].endedAt !== undefined, true)

    const proj = await req('/api/projects', 'POST', { name: '生活' })
    assert.equal(proj.json.ok, true)
    assert.equal(proj.json.data.name, '生活')

    const bad = await req('/api/nope')
    assert.equal(bad.status, 404)
    assert.equal(bad.json.ok, false)
  } finally {
    await ui.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Web 面板：拒绝跨源请求与非 JSON 请求体', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-web-sec-'))
  const ui = await startWebUi({ port: 0, config: { dataDir: dir, timezone: 'Asia/Shanghai' } })
  try {
    const badOrigin = await fetch(ui.url + '/api/quick-add', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ text: '不应创建' }),
    })
    assert.equal(badOrigin.status, 403)

    const badType = await fetch(ui.url + '/api/quick-add', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ text: '不应创建' }),
    })
    assert.equal(badType.status, 400)

    const badHost = await new Promise((resolve, reject) => {
      const url = new URL(ui.url)
      const r = request(
        { hostname: url.hostname, port: url.port, path: '/api/bootstrap', headers: { host: 'evil.example' } },
        (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)) },
      )
      r.on('error', reject)
      r.end()
    })
    assert.equal(badHost, 403)

    const boot = await (await fetch(ui.url + '/api/bootstrap')).json()
    assert.equal(boot.data.tasks.length, 0)
  } finally {
    await ui.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('同源挂载：前缀路由提供页面与 API，前缀外 404，跨站请求被拒', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-mount-'))
  const resolved = resolveConfig({ dataDir: dir, timezone: 'Asia/Shanghai' })
  const ctx = new Context()
  const service = new TaskFlowService(ctx, resolved)
  const handler = createWebPanelHandler(service, resolved, { prefix: PANEL_MOUNT, rejectCrossSite: true })
  const server = createServer((req, res) => { void handler(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const origin = `http://127.0.0.1:${port}`
  try {
    const page = await fetch(`${origin}${PANEL_MOUNT}/`)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /任务流/)

    const boot = await (await fetch(`${origin}${PANEL_MOUNT}/api/bootstrap`)).json()
    assert.equal(boot.ok, true)
    assert.equal(boot.data.projects[0].id, 'inbox')

    const added = await fetch(`${origin}${PANEL_MOUNT}/api/quick-add`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '同源挂载创建的任务' }),
    })
    assert.equal(added.status, 200)
    assert.equal((await added.json()).ok, true)

    const outside = await fetch(`${origin}/api/bootstrap`)
    assert.equal(outside.status, 404)

    const cross = await fetch(`${origin}${PANEL_MOUNT}/api/quick-add`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
      body: JSON.stringify({ text: '不应创建' }),
    })
    assert.equal(cross.status, 403)

    const snapshot = await service.snapshot()
    assert.equal(snapshot.db.tasks.length, 1)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await service.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
