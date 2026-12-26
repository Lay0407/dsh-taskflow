import { type Priority, type RecurrenceRule } from './model.js';
export interface QuickAddParse {
    title: string;
    priority: Priority;
    dueDate?: string;
    dueTime?: string;
    tags: string[];
    projectName?: string;
    recurrence?: RecurrenceRule;
    reminderMinutes?: number;
    estPomodoros: number;
    /** 解析出的可确认字段说明，便于 Agent 向用户复核 */
    recognized: string[];
}
/** 滴答清单风格的中文自然语言快速解析 */
export declare function parseQuickAdd(input: string, now?: number, timeZone?: string, defaultReminderMinutes?: number): QuickAddParse;
