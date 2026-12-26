import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { request } from 'node:http'
import { startWebUi } from '../lib/web.js'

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
    assert.match(await page.text(), /任务流/)

    const init = await req('/api/bootstrap')
    assert.equal(init.json.ok, true)
    assert.equal(init.json.data.projects[0].id, 'inbox')

    const added = await req('/api/quick-add', 'POST', { text: '明天下午3点 高优先级 交周报 #工作' })
    assert.equal(added.json.ok, true)
    assert.equal(added.json.data.task.title, '交周报')
    assert.equal(added.json.data.task.priority, 3)
    assert.deepEqual(added.json.data.task.tags, ['工作'])

    const id = added.json.data.task.id
    const done = await req(`/api/tasks/${id}/complete`, 'POST')
    assert.equal(done.json.ok, true)
    assert.equal(done.json.data.task.status, 'completed')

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
