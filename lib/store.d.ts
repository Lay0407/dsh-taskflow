import { Service, type Context } from '@deepseek-ai/cordis';
import type { ResolvedConfig } from './config.js';
import { type FocusSession, type Habit, type Priority, type Project, type RecurrenceRule, type Task, type TickTickDatabase } from './model.js';
import { type QuickAddParse } from './quickadd.js';
export declare class TickTickError extends Error {
    readonly code: string;
    constructor(message: string, code: string);
}
export interface TaskInput {
    title: string;
    description?: string;
    projectId?: string;
    projectName?: string;
    priority?: number;
    dueDate?: string;
    dueTime?: string;
    startDate?: string;
    reminderMinutes?: number;
    recurrence?: RecurrenceRule;
    tags?: string[];
    subtasks?: string[];
    estPomodoros?: number;
}
export interface TaskFilter {
    view?: 'inbox' | 'today' | 'upcoming' | 'all' | 'completed' | 'trash';
    projectId?: string;
    projectName?: string;
    tag?: string;
    priority?: number;
    keyword?: string;
    from?: string;
    to?: string;
    includeCompleted?: boolean;
    limit?: number;
}
export interface Briefing {
    date: string;
    overdueCount: number;
    todayCount: number;
    completedTodayCount: number;
    activeCount: number;
    focusMinutesToday: number;
    habitCheckinsToday: number;
    habitPendingToday: number;
    overdue: Task[];
    todayTasks: Task[];
    pendingHabits: string[];
}
export declare class TickTickService extends Service {
    private readonly config;
    private db;
    private queue;
    private readonly dataFile;
    private readonly backupFile;
    constructor(ctx: Context, config: ResolvedConfig);
    get timezone(): string;
    get pomodoroMinutes(): number;
    /** 串行化所有读写，避免并发写导致数据竞争 */
    private enqueue;
    private ensureLoaded;
    private persist;
    private today;
    private resolveProjectId;
    private validateTimeFields;
    private buildTask;
    private insertTask;
    /** 自然语言快速收集（核心体验） */
    quickAdd(input: string): Promise<{
        task: Task;
        parsed: QuickAddParse;
    }>;
    createTask(input: TaskInput): Promise<Task>;
    updateTask(id: string, patch: Partial<TaskInput>): Promise<Task>;
    /** 完成任务；若为重复任务，自动按规则生成下一实例 */
    completeTask(id: string): Promise<{
        task: Task;
        next?: Task;
    }>;
    deleteTask(id: string, permanent?: boolean): Promise<{
        deleted: boolean;
    }>;
    queryTasks(filter?: TaskFilter): Promise<Task[]>;
    todayView(): Promise<{
        date: string;
        overdue: Task[];
        today: Task[];
        planned: Task[];
    }>;
    calendar(from: string, to: string): Promise<Record<string, Task[]>>;
    projectList(): Promise<Project[]>;
    projectCreate(name: string, color?: string): Promise<Project>;
    projectRename(id: string, name: string): Promise<Project>;
    projectArchive(id: string): Promise<{
        archived: boolean;
    }>;
    subtaskAdd(taskId: string, title: string): Promise<Task>;
    subtaskToggle(taskId: string, subtaskId: string, done?: boolean): Promise<Task>;
    subtaskRemove(taskId: string, subtaskId: string): Promise<Task>;
    focusStart(taskId?: string, plannedMinutes?: number): Promise<FocusSession>;
    focusFinish(interrupted?: boolean): Promise<FocusSession>;
    focusList(limit?: number): Promise<FocusSession[]>;
    habitCreate(name: string, recurrence: RecurrenceRule): Promise<Habit>;
    habitCheckin(id: string, date?: string, checked?: boolean): Promise<Habit>;
    habitList(): Promise<Array<Habit & {
        dueToday: boolean;
        checkedToday: boolean;
    }>>;
    briefing(): Promise<Briefing>;
    /** 由定时器每分钟调用：返回并标记本分钟应触发的到期提醒 */
    checkReminders(now?: number): Promise<Array<{
        task: Task;
        dueAt: string;
    }>>;
    /** 会话创建时的轻量简报（供其他插件通过事件消费） */
    sessionBriefing(): Promise<Briefing>;
    /** 供未来 UI 半侧通过 RPC 调用的统一快照 */
    snapshot(): Promise<{
        db: TickTickDatabase;
        today: string;
    }>;
    /** 插件卸载时等待所有写入完成（写操作本身已即时落盘） */
    dispose(): Promise<void>;
}
export declare function upcomingDate(days: number, timeZone: string, now?: number): string;
export type { Priority, RecurrenceRule, Task, Project, Habit, FocusSession };
