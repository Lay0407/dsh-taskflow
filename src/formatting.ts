import { priorityLabel, type Task } from './model.js'
import type { Briefing } from './store.js'

export interface TextBlock {
  type: 'text'
  text: string
}

export function textBlock(text: string): TextBlock[] {
  return [{ type: 'text', text }]
}

export function formatTask(task: Task): string {
  const parts: string[] = []
  parts.push(task.status === 'completed' ? '[x]' : '[ ]')
  parts.push(task.title)
  if (task.priority > 0) parts.push(`[${priorityLabel(task.priority)}]`)
  if (task.dueDate) parts.push(`@${task.dueDate}${task.dueTime ? ` ${task.dueTime}` : ''}`)
  if (task.recurrence) parts.push(`[重复:${task.recurrence.freq}]`)
  if (task.tags.length) parts.push(task.tags.map((t) => `#${t}`).join(' '))
  if (task.subtasks.length) {
    const done = task.subtasks.filter((s) => s.completed).length
    parts.push(`(子任务 ${done}/${task.subtasks.length})`)
  }
  if (task.estPomodoros > 1) parts.push(`(番茄 ${task.completedPomodoros}/${task.estPomodoros})`)
  return parts.join(' ')
}

export function formatTaskList(tasks: Task[], heading: string): string {
  if (!tasks.length) return `${heading}：暂无任务`
  return `${heading}（${tasks.length}）\n${tasks.map((t) => `  ${formatTask(t)}`).join('\n')}`
}

export function formatBriefing(b: Briefing): string {
  const lines = [
    `今日简报 ${b.date}`,
    `  待办 ${b.todayCount} · 逾期 ${b.overdueCount} · 今日已完成 ${b.completedTodayCount} · 活跃总计 ${b.activeCount}`,
    `  专注 ${b.focusMinutesToday} 分钟 · 习惯打卡 ${b.habitCheckinsToday}/${b.habitCheckinsToday + b.habitPendingToday}`,
  ]
  if (b.overdue.length) lines.push(`逾期：\n${b.overdue.map((t) => `  ${formatTask(t)}`).join('\n')}`)
  if (b.todayTasks.length) lines.push(`今日到期：\n${b.todayTasks.map((t) => `  ${formatTask(t)}`).join('\n')}`)
  if (b.pendingHabits.length) lines.push(`待打卡习惯：${b.pendingHabits.join('、')}`)
  return lines.join('\n')
}

export function presentationMeta(
  kind: string,
  count: number,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return { plugin: 'dsh-ticktick', kind, count, ...extra }
}
