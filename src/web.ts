import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { Config, resolveConfig, type ResolvedConfig } from './config.js'
import { TaskFlowError, TaskFlowService } from './store.js'
import type { Priority, RecurrenceRule } from './model.js'

/** 挂载到 DSH webServer 的同源路径前缀；远程 / 域名访问时浏览器从当前域名加载面板 */
export const PANEL_MOUNT = '/__taskflow'

export interface WebPanelHandlerOptions {
  /** 面板挂载前缀（如 PANEL_MOUNT）；handler 会先剥掉前缀再匹配内部路由 */
  prefix?: string
  /** 额外的请求准入校验（独立监听时用于同源 / Host 校验；挂载到 DSH 时由宿主鉴权） */
  allowRequest?: (req: IncomingMessage) => boolean
  /** 拒绝浏览器标记为 cross-site 的请求（同源挂载时防 CSRF） */
  rejectCrossSite?: boolean
}

export interface WebUiOptions {
  /** 监听端口，默认 13090；传 0 由系统分配 */
  port?: number
  /** 监听地址，默认仅 127.0.0.1 */
  host?: string
  /** 复用与 DSH 插件相同的配置（尤其是 dataDir 与 timezone） */
  config?: Config
}

export interface WebUiHandle {
  url: string
  port: number
  close: () => Promise<void>
}

const pagePath = fileURLToPath(new URL('../web/index.html', import.meta.url))
const maxBodyBytes = 1024 * 1024

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** 阻止跨站页面与 DNS rebinding 访问本机待办数据 */
function isAllowedRequest(req: IncomingMessage, host: string, port: number): boolean {
  const origin = req.headers.origin
  if (origin) {
    const allowed = new Set([`http://${host}:${port}`, `http://localhost:${port}`, `http://127.0.0.1:${port}`])
    if (!allowed.has(origin)) return false
  }
  const reqHost = req.headers.host
  if (reqHost) {
    const allowedHosts = new Set([`${host}:${port}`, host])
    if (host === '127.0.0.1' || host === 'localhost') {
      for (const h of ['localhost', '127.0.0.1']) {
        allowedHosts.add(`${h}:${port}`)
        allowedHosts.add(h)
      }
    }
    if (!allowedHosts.has(reqHost)) return false
  }
  return true
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const contentType = req.headers['content-type'] ?? ''
  if (contentType && !/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new TaskFlowError('请求 Content-Type 应为 application/json', 'INVALID_CONTENT_TYPE')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > maxBodyBytes) throw new TaskFlowError('请求体过大', 'BODY_TOO_LARGE')
    chunks.push(buf)
  }
  if (!chunks.length) return {}
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TaskFlowError('请求体应为 JSON 对象', 'INVALID_BODY')
  }
  return parsed as Record<string, unknown>
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TaskFlowError(`字段 ${field} 应为非空字符串`, 'INVALID_FIELD')
  }
  return value.trim()
}

function asPriority(value: unknown): Priority | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0 || n > 3) {
    throw new TaskFlowError('优先级应为 0–3', 'INVALID_PRIORITY')
  }
  return n as Priority
}

function asRecurrence(value: unknown): RecurrenceRule | undefined {
  if (!value) return undefined
  if (typeof value !== 'object') throw new TaskFlowError('重复规则格式不正确', 'INVALID_RECURRENCE')
  const r = value as Record<string, unknown>
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(String(r.freq))) {
    throw new TaskFlowError('重复频率应为 daily/weekly/monthly/yearly', 'INVALID_RECURRENCE')
  }
  return {
    freq: r.freq as RecurrenceRule['freq'],
    interval: Math.max(1, Math.floor(Number(r.interval) || 1)),
    ...(Array.isArray(r.byWeekday) ? { byWeekday: r.byWeekday.map(Number) } : {}),
    ...(typeof r.until === 'string' && r.until ? { until: r.until } : {}),
    ...(r.remaining !== undefined ? { remaining: Math.max(0, Math.floor(Number(r.remaining) || 0)) } : {}),
  }
}

export function createWebPanelHandler(
  service: TaskFlowService,
  resolved: ResolvedConfig,
  options: WebPanelHandlerOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '')

  async function dispatch(method: string, pathname: string, body: Record<string, unknown>): Promise<unknown> {
    const seg = pathname.split('/').filter(Boolean).slice(1) // 去掉 'api'

    if (method === 'GET' && (seg.length === 0 || seg[0] === 'bootstrap')) {
      const [todayView, projects, habits, briefing, focusSessions, snapshot] = await Promise.all([
        service.todayView(),
        service.projectList(),
        service.habitList(),
        service.briefing(),
        service.focusList(20),
        service.snapshot(),
      ])
      return {
        today: todayView.date,
        projects,
        habits,
        briefing,
        focusSessions,
        tasks: snapshot.db.tasks,
        dataDir: resolved.dataDir,
        timezone: resolved.timezone,
      }
    }

    if (method === 'POST' && seg[0] === 'quick-add') {
      return service.quickAdd(asString(body.text, 'text'))
    }

    if (method === 'POST' && seg[0] === 'tasks' && seg.length === 1) {
      return service.createTask({
        title: asString(body.title, 'title'),
        ...(body.description !== undefined ? { description: String(body.description) } : {}),
        ...(body.projectId !== undefined ? { projectId: String(body.projectId) } : {}),
        ...(body.projectName !== undefined ? { projectName: String(body.projectName) } : {}),
        ...(body.priority !== undefined ? { priority: asPriority(body.priority) } : {}),
        ...(body.dueDate !== undefined ? { dueDate: String(body.dueDate) || undefined } : {}),
        ...(body.dueTime !== undefined ? { dueTime: String(body.dueTime) || undefined } : {}),
        ...(body.startDate !== undefined ? { startDate: String(body.startDate) || undefined } : {}),
        ...(body.reminderMinutes !== undefined ? { reminderMinutes: Number(body.reminderMinutes) } : {}),
        ...(body.recurrence !== undefined ? { recurrence: asRecurrence(body.recurrence) } : {}),
        ...(Array.isArray(body.tags) ? { tags: body.tags.map(String) } : {}),
        ...(body.estPomodoros !== undefined ? { estPomodoros: Number(body.estPomodoros) } : {}),
      })
    }

    if (seg[0] === 'tasks' && seg[1]) {
      const id = seg[1]
      if (method === 'PATCH' && seg.length === 2) {
        const patch: Record<string, unknown> = {}
        for (const key of ['title', 'description', 'projectId', 'dueDate', 'dueTime', 'startDate']) {
          if (body[key] !== undefined) patch[key] = body[key]
        }
        if (body.priority !== undefined) patch.priority = asPriority(body.priority)
        if (body.reminderMinutes !== undefined) patch.reminderMinutes = Number(body.reminderMinutes)
        if (body.recurrence !== undefined) patch.recurrence = asRecurrence(body.recurrence)
        if (body.tags !== undefined) patch.tags = Array.isArray(body.tags) ? body.tags.map(String) : []
        if (body.estPomodoros !== undefined) patch.estPomodoros = Number(body.estPomodoros)
        return service.updateTask(id, patch as Parameters<typeof service.updateTask>[1])
      }
      if (method === 'POST' && seg[2] === 'complete') return service.completeTask(id)
      if (method === 'POST' && seg[2] === 'delete') return service.deleteTask(id, body.permanent === true)
    }

    if (method === 'POST' && seg[0] === 'projects' && seg.length === 1) {
      return service.projectCreate(asString(body.name, 'name'), typeof body.color === 'string' ? body.color : undefined)
    }
    if (method === 'POST' && seg[0] === 'projects' && seg[2] === 'rename') {
      return service.projectRename(seg[1], asString(body.name, 'name'))
    }
    if (method === 'POST' && seg[0] === 'projects' && seg[2] === 'archive') {
      return service.projectArchive(seg[1])
    }

    if (method === 'POST' && seg[0] === 'subtasks') {
      if (seg[1] === 'toggle') {
        return service.subtaskToggle(asString(body.taskId, 'taskId'), asString(body.subtaskId, 'subtaskId'), body.done === undefined ? undefined : Boolean(body.done))
      }
      if (seg[1] === 'remove') {
        return service.subtaskRemove(asString(body.taskId, 'taskId'), asString(body.subtaskId, 'subtaskId'))
      }
      return service.subtaskAdd(asString(body.taskId, 'taskId'), asString(body.title, 'title'))
    }

    if (method === 'GET' && seg[0] === 'briefing') return service.briefing()

    if (method === 'POST' && seg[0] === 'habits' && seg.length === 1) {
      return service.habitCreate(asString(body.name, 'name'), asRecurrence(body.recurrence) ?? { freq: 'daily', interval: 1 })
    }
    if (method === 'POST' && seg[0] === 'habits' && seg[2] === 'checkin') {
      return service.habitCheckin(seg[1], typeof body.date === 'string' ? body.date : undefined, body.checked === undefined ? true : Boolean(body.checked))
    }

    if (method === 'POST' && seg[0] === 'focus' && seg[1] === 'start') {
      return service.focusStart(typeof body.taskId === 'string' ? body.taskId : undefined, body.plannedMinutes === undefined ? undefined : Number(body.plannedMinutes))
    }
    if (method === 'POST' && seg[0] === 'focus' && seg[1] === 'finish') {
      return service.focusFinish(body.interrupted === true)
    }

    throw new TaskFlowError(`未知接口：${method} ${pathname}`, 'NOT_FOUND')
  }

  return async (req, res) => {
    try {
      if (options.allowRequest && !options.allowRequest(req)) {
        res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: '拒绝跨源请求', code: 'FORBIDDEN' }))
        return
      }
      if (options.rejectCrossSite && req.headers['sec-fetch-site'] === 'cross-site') {
        res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: '拒绝跨站请求', code: 'FORBIDDEN' }))
        return
      }
      const url = new URL(req.url ?? '/', 'http://panel.local')
      let pathname = url.pathname
      if (prefix) {
        if (pathname !== prefix && !pathname.startsWith(prefix + '/')) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
          res.end('Not found')
          return
        }
        pathname = pathname.slice(prefix.length) || '/'
      }
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const html = await readFile(pagePath)
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(html)
        return
      }
      if (!pathname.startsWith('/api')) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }
      const body = req.method === 'GET' ? {} : await readJsonBody(req)
      const data = await dispatch(req.method ?? 'GET', pathname, body)
      sendJson(res, 200, { ok: true, data })
    } catch (err) {
      if (err instanceof TaskFlowError) {
        const status = err.code === 'NOT_FOUND' ? 404 : 400
        sendJson(res, status, { ok: false, error: err.message, code: err.code })
      } else if (err instanceof SyntaxError) {
        sendJson(res, 400, { ok: false, error: 'JSON 解析失败', code: 'INVALID_JSON' })
      } else {
        console.error('[dsh-taskflow web]', err)
        sendJson(res, 500, { ok: false, error: '服务器内部错误', code: 'INTERNAL' })
      }
    }
  }
}

export async function startWebUi(options: WebUiOptions = {}): Promise<WebUiHandle> {
  const host = options.host ?? '127.0.0.1'
  const port = options.port ?? 13090
  const resolved = resolveConfig(options.config ?? {})
  const ctx = new Context()
  const service = new TaskFlowService(ctx, resolved)

  let actualPort = port
  const server = createServer(
    createWebPanelHandler(service, resolved, {
      allowRequest: (req) => isAllowedRequest(req, host, actualPort),
    }),
  )

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })

  const addr = server.address()
  actualPort = typeof addr === 'object' && addr ? addr.port : port
  return {
    url: `http://${host}:${actualPort}`,
    port: actualPort,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      await service.dispose()
    },
  }
}
