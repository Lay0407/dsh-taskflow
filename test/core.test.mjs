import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { parseQuickAdd } from '../lib/quickadd.js'
import { nextOccurrence, matchesOccurrence } from '../lib/recurrence.js'
import { addDays, localDate } from '../lib/model.js'
import { TaskFlowService } from '../lib/store.js'
import { registerTools } from '../lib/tools.js'
import { assertObjectJsonSchema } from '@deepseek-ai/dsh-tools'

const now = Date.parse('2026-12-26T09:00:00+08:00')
const tz = 'Asia/Shanghai'

test('自然语言快速解析：日期/时间/优先级/标签/清单/提醒/番茄', () => {
  const p = parseQuickAdd('明天下午3点 高优先级 交周报 #工作 @工作 提醒我 2个番茄', now, tz, 15)
  assert.equal(p.dueDate, '2026-12-27')
  assert.equal(p.dueTime, '15:00')
  assert.equal(p.priority, 3)
  assert.deepEqual(p.tags, ['工作'])
  assert.equal(p.projectName, '工作')
  assert.equal(p.reminderMinutes, 15)
  assert.equal(p.estPomodoros, 2)
  assert.equal(p.title, '交周报')
  assert.ok(p.recognized.length >= 5)
})

test('自然语言快速解析：重复规则与简写优先级', () => {
  const p = parseQuickAdd('每天 晚上8点 喝水 !1', now, tz, 15)
  assert.equal(p.dueTime, '20:00')
  assert.equal(p.priority, 1)
  assert.deepEqual(p.recurrence, { freq: 'daily', interval: 1 })
  assert.equal(p.title, '喝水')
})

test('重复规则：每周指定星期与月末', () => {
  assert.equal(nextOccurrence({ freq: 'weekly', interval: 1, byWeekday: [1, 3, 5] }, '2026-12-26'), '2026-12-28')
  assert.equal(nextOccurrence({ freq: 'monthly', interval: 1 }, '2026-01-31'), '2026-02-28')
  assert.equal(matchesOccurrence({ freq: 'daily', interval: 2 }, '2026-12-26', '2026-12-30'), true)
  assert.equal(matchesOccurrence({ freq: 'daily', interval: 2 }, '2026-12-26', '2026-12-29'), false)
})

test('服务层：CRUD、重复续期、提醒、番茄、习惯与持久化', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-test-'))
  const config = {
    dataDir: dir,
    timezone: tz,
    defaultProjectId: 'inbox',
    reminderLeadMinutes: 15,
    pomodoroMinutes: 25,
    autoBriefing: false,
    maxListResults: 50,
    enableReminderTimer: false,
  }
  const ctx = new Context()
  const svc = new TaskFlowService(ctx, config)
  const today = localDate(Date.now(), tz)
  const tomorrow = addDays(today, 1)
  try {
    const events = []
    ctx.on('taskflow/task-created', (t) => events.push(`created:${t.title}`))
    ctx.on('taskflow/task-completed', (t) => events.push(`completed:${t.title}`))

    const { task, parsed } = await svc.quickAdd('明天下午3点 高优先级 交周报 #工作 提醒我')
    assert.equal(task.dueDate, tomorrow)
    assert.equal(task.dueTime, '15:00')
    assert.equal(task.priority, 3)
    assert.equal(parsed.title, '交周报')

    // 清单创建与按清单查询
    const work = await svc.projectCreate('工作')
    await svc.updateTask(task.id, { projectId: work.id })
    const byProject = await svc.queryTasks({ projectId: work.id })
    assert.equal(byProject.length, 1)

    // 子任务与番茄
    await svc.subtaskAdd(task.id, '整理数据')
    const withSub = await svc.subtaskToggle(task.id, (await svc.queryTasks({ projectId: work.id }))[0].subtasks[0].id, true)
    assert.equal(withSub.subtasks[0].completed, true)
    await svc.focusStart(task.id, 25)
    const session = await svc.focusFinish(false)
    assert.equal(session.interrupted, false)

    // 重复任务完成后自动生成下一实例
    const daily = await svc.createTask({ title: '每日站会', dueDate: today, dueTime: '09:30', recurrence: { freq: 'daily', interval: 1 } })
    const { next } = await svc.completeTask(daily.id)
    assert.equal(next?.dueDate, tomorrow)
    assert.equal((await svc.queryTasks({ keyword: '每日站会' })).length, 1)
    assert.ok(events.includes('created:每日站会'))
    assert.ok(events.includes('completed:每日站会'))

    // 提醒判定：15:00 的任务，14:45 应触发
    const due = await svc.checkReminders(Date.parse(`${tomorrow}T14:45:00+08:00`))
    assert.equal(due.length, 1)
    assert.equal(due[0].task.id, task.id)
    const repeat = await svc.checkReminders(Date.parse(`${tomorrow}T14:46:00+08:00`))
    assert.equal(repeat.length, 0)

    // 习惯打卡
    const habit = await svc.habitCreate('阅读', { freq: 'daily', interval: 1 })
    await svc.habitCheckin(habit.id, today)
    const habits = await svc.habitList()
    assert.equal(habits[0].checkedToday, true)

    // 简报与日历
    const briefing = await svc.briefing()
    assert.equal(briefing.date, today)
    // 今日完成的任务应计入简报（回归：queryTasks 默认过滤已完成任务导致计数恒为 0）
    assert.ok(briefing.completedTodayCount >= 1)
    const calendar = await svc.calendar(today, addDays(today, 2))
    assert.ok(calendar[tomorrow]?.length >= 1)
  } finally {
    await svc.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('全部 13 个工具定义符合 DSH schema 契约', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-tools-'))
  const ctx = new Context()
  const svc = new TaskFlowService(ctx, {
    dataDir: dir, timezone: tz, defaultProjectId: 'inbox',
    reminderLeadMinutes: 15, pomodoroMinutes: 25, autoBriefing: false,
    maxListResults: 50, enableReminderTimer: false,
  })
  try {
    const defs = []
    const fakeCtx = { tools: { register: (def) => defs.push(def) } }
    registerTools(fakeCtx, svc, svc.config)
    assert.equal(defs.length, 13)
    for (const def of defs) {
      assert.match(def.name, /^taskflow_[a-z_]+$/)
      assert.ok(def.description)
      assertObjectJsonSchema(def.parameters)
      assert.ok(def.output && typeof def.output.schema === 'object')
      assert.equal(typeof def.output.render, 'function')
      assert.equal(typeof def.execute, 'function')
    }
  } finally {
    await svc.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('持久化：仅创建任务即写盘，重启后仍可读取', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-taskflow-persist-'))
  const config = {
    dataDir: dir, timezone: tz, defaultProjectId: 'inbox',
    reminderLeadMinutes: 15, pomodoroMinutes: 25, autoBriefing: false,
    maxListResults: 50, enableReminderTimer: false,
  }
  const make = () => new TaskFlowService(new Context(), config)
  const svc = make()
  try {
    await svc.createTask({ title: '仅创建即落盘' })
    const reopened = make()
    try {
      const items = await reopened.queryTasks({ keyword: '仅创建即落盘' })
      assert.equal(items.length, 1, '创建后无需其他写操作也应能从磁盘读回')
    } finally {
      await reopened.dispose()
    }
  } finally {
    await svc.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
