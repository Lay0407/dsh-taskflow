/** 滴答清单优先级：0 无 / 1 低 / 2 中 / 3 高 */
export type Priority = 0 | 1 | 2 | 3;
export type TaskStatus = 'active' | 'completed' | 'trashed';
export type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly';
export interface RecurrenceRule {
    freq: RecurrenceFreq;
    interval: number;
    /** 0=周日 ... 6=周六，仅 weekly 使用 */
    byWeekday?: number[];
    /** 截止日期 YYYY-MM-DD，含当日 */
    until?: string;
    /** 剩余生成次数（不含当前实例） */
    remaining?: number;
}
export interface Subtask {
    id: string;
    title: string;
    completed: boolean;
}
export interface Task {
    id: string;
    title: string;
    description?: string;
    projectId: string;
    priority: Priority;
    status: TaskStatus;
    /** 本地日期 YYYY-MM-DD，不含时区偏移 */
    dueDate?: string;
    /** 本地时间 HH:mm */
    dueTime?: string;
    startDate?: string;
    /** 提前多少分钟提醒 */
    reminderMinutes?: number;
    /** 已发提醒的任务键，防止同一分钟重复触发 */
    reminderSentKey?: string;
    recurrence?: RecurrenceRule;
    tags: string[];
    subtasks: Subtask[];
    estPomodoros: number;
    completedPomodoros: number;
    sortOrder: number;
    createdAt: number;
    updatedAt: number;
    completedAt?: number;
}
export interface Project {
    id: string;
    name: string;
    kind: 'inbox' | 'custom';
    color?: string;
    archived: boolean;
    sortOrder: number;
    createdAt: number;
}
export interface Habit {
    id: string;
    name: string;
    recurrence: RecurrenceRule;
    checkins: string[];
    createdAt: number;
    archived: boolean;
}
export interface FocusSession {
    id: string;
    taskId?: string;
    startedAt: number;
    endedAt?: number;
    plannedMinutes: number;
    actualMinutes?: number;
    interrupted: boolean;
}
export interface TickTickDatabase {
    version: 1;
    tasks: Task[];
    projects: Project[];
    habits: Habit[];
    focusSessions: FocusSession[];
    updatedAt: number;
}
export declare function newId(prefix: string): string;
export declare function createDatabase(now?: number): TickTickDatabase;
/** 按指定时区取本地日期 YYYY-MM-DD */
export declare function localDate(now: number, timeZone?: string): string;
export declare function isValidDate(value: string): boolean;
export declare function isValidTime(value: string): boolean;
export declare function addDays(date: string, days: number): string;
/** 返回 0=周日 ... 6=周六 */
export declare function weekdayOf(date: string): number;
export declare function priorityLabel(priority: Priority): string;
export declare function clampPriority(value: number): Priority;
