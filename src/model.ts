import { randomUUID } from 'node:crypto'

/** 滴答清单优先级：0 无 / 1 低 / 2 中 / 3 高 */
export type Priority = 0 | 1 | 2 | 3
export type TaskStatus = 'active' | 'completed' | 'trashed'
export type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface RecurrenceRule {
  freq: RecurrenceFreq
  interval: number
  /** 0=周日 ... 6=周六，仅 weekly 使用 */
  byWeekday?: number[]
  /** 截止日期 YYYY-MM-DD，含当日 */
  until?: string
  /** 剩余生成次数（不含当前实例） */
  remaining?: number
}

export interface Subtask {
  id: string
  title: string
  completed: boolean
}

export interface Task {
  id: string
  title: string
  description?: string
  projectId: string
  priority: Priority
  status: TaskStatus
  /** 本地日期 YYYY-MM-DD，不含时区偏移 */
  dueDate?: string
  /** 本地时间 HH:mm */
  dueTime?: string
  startDate?: string
  /** 提前多少分钟提醒 */
  reminderMinutes?: number
  /** 已发提醒的任务键，防止同一分钟重复触发 */
  reminderSentKey?: string
  recurrence?: RecurrenceRule
  tags: string[]
  subtasks: Subtask[]
  estPomodoros: number
  completedPomodoros: number
  sortOrder: number
  createdAt: number
  updatedAt: number
  completedAt?: number
}

export interface Project {
  id: string
  name: string
  kind: 'inbox' | 'custom'
  color?: string
  archived: boolean
  sortOrder: number
  createdAt: number
}

export interface Habit {
  id: string
  name: string
  recurrence: RecurrenceRule
  checkins: string[]
  createdAt: number
  archived: boolean
}

export interface FocusSession {
  id: string
  taskId?: string
  startedAt: number
  endedAt?: number
  plannedMinutes: number
  actualMinutes?: number
  interrupted: boolean
}

export interface TickTickDatabase {
  version: 1
  tasks: Task[]
  projects: Project[]
  habits: Habit[]
  focusSessions: FocusSession[]
  updatedAt: number
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().slice(0, 12)}`
}

export function createDatabase(now = Date.now()): TickTickDatabase {
  return {
    version: 1,
    tasks: [],
    projects: [
      {
        id: 'inbox',
        name: '收件箱',
        kind: 'inbox',
        archived: false,
        sortOrder: 0,
        createdAt: now,
      },
    ],
    habits: [],
    focusSessions: [],
    updatedAt: now,
  }
}

/** 按指定时区取本地日期 YYYY-MM-DD */
export function localDate(now: number, timeZone = 'Asia/Shanghai'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(now))
    const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? ''
    return `${get('year')}-${get('month')}-${get('day')}`
  } catch {
    const d = new Date(now)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function isValidTime(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false
  const [h, m] = value.split(':').map(Number)
  return h >= 0 && h <= 23 && m >= 0 && m <= 59
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

/** 返回 0=周日 ... 6=周六 */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function priorityLabel(priority: Priority): string {
  return ['无', '低', '中', '高'][priority] ?? '无'
}

export function clampPriority(value: number): Priority {
  if (value <= 0) return 0
  if (value >= 3) return 3
  return Math.round(value) as Priority
}
