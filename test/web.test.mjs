import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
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
    assert.match(await page.text(), /TaskFlow/)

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
