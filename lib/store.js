import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Service } from '@deepseek-ai/cordis';
import { addDays, clampPriority, createDatabase, isValidDate, isValidTime, localDate, newId, } from './model.js';
import { matchesOccurrence, nextOccurrence, normalizeRule } from './recurrence.js';
import { parseQuickAdd } from './quickadd.js';
export class TaskFlowError extends Error {
    code;
    constructor(message, code) {
        super(message);
        this.code = code;
        this.name = 'TaskFlowError';
    }
}
function localTime(now, timeZone) {
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone, hour12: false, hour: '2-digit', minute: '2-digit',
        }).formatToParts(new Date(now));
        const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
        const hour = get('hour') === '24' ? '00' : get('hour');
        return `${hour}:${get('minute')}`;
    }
    catch {
        const d = new Date(now);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
}
/** 把本地日期时间转成"自纪元起的墙钟分钟数"，用于提醒判定，避免时区偏移误差 */
function wallMinutes(date, time) {
    const [y, m, d] = date.split('-').map(Number);
    const [h, min] = time.split(':').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 60_000) + h * 60 + min;
}
function assertDate(date) {
    if (date !== undefined && !isValidDate(date)) {
        throw new TaskFlowError(`日期格式应为 YYYY-MM-DD：${date}`, 'INVALID_DATE');
    }
}
function assertTime(time) {
    if (time !== undefined && !isValidTime(time)) {
        throw new TaskFlowError(`时间格式应为 HH:mm：${time}`, 'INVALID_TIME');
    }
}
function cleanTitle(title) {
    const value = (title ?? '').trim();
    if (!value)
        throw new TaskFlowError('任务标题不能为空', 'EMPTY_TITLE');
    if (value.length > 500)
        throw new TaskFlowError('任务标题不能超过 500 字', 'TITLE_TOO_LONG');
    return value;
}
function cleanTags(tags) {
    if (!tags)
        return [];
    const result = [];
    for (const raw of tags) {
        const tag = String(raw).replace(/^#/, '').trim().slice(0, 40);
        if (tag && !result.includes(tag))
            result.push(tag);
    }
    return result.slice(0, 20);
}
function emitEvent(ctx, event, payload) {
    const emitter = ctx;
    emitter.emit(event, payload);
}
export class TaskFlowService extends Service {
    config;
    db;
    queue = Promise.resolve();
    dataFile;
    backupFile;
    constructor(ctx, config) {
        super(ctx, 'taskflow');
        this.config = config;
        this.dataFile = path.join(config.dataDir, 'tasks.json');
        this.backupFile = path.join(config.dataDir, 'tasks.json.bak');
    }
    get timezone() {
        return this.config.timezone;
    }
    get pomodoroMinutes() {
        return this.config.pomodoroMinutes;
    }
    /** 串行化所有读写，避免并发写导致数据竞争 */
    enqueue(fn) {
        const run = this.queue.then(fn, fn);
        this.queue = run.then(() => undefined, () => undefined);
        return run;
    }
    async ensureLoaded() {
        if (this.db)
            return this.db;
        await mkdir(this.config.dataDir, { recursive: true });
        try {
            const raw = await readFile(this.dataFile, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed.version !== 1 || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.projects)) {
                throw new Error('unsupported database shape');
            }
            this.db = {
                ...parsed,
                habits: Array.isArray(parsed.habits) ? parsed.habits : [],
                focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
            };
        }
        catch (primaryError) {
            try {
                const backup = await readFile(this.backupFile, 'utf8');
                const parsed = JSON.parse(backup);
                this.db = parsed;
                await this.persist();
            }
            catch {
                this.db = createDatabase();
                await this.persist();
                void primaryError;
            }
        }
        return this.db;
    }
    async persist() {
        if (!this.db)
            return;
        this.db.updatedAt = Date.now();
        const tmp = `${this.dataFile}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
        const content = JSON.stringify(this.db, null, 2);
        await writeFile(tmp, content, 'utf8');
        try {
            await copyFile(this.dataFile, this.backupFile);
        }
        catch {
            // 首次写入没有旧文件，忽略
        }
        await rename(tmp, this.dataFile);
    }
    today(now = Date.now()) {
        return localDate(now, this.config.timezone);
    }
    resolveProjectId(db, projectId, projectName) {
        if (projectName) {
            const found = db.projects.find((p) => !p.archived && p.name === projectName);
            if (!found)
                throw new TaskFlowError(`清单不存在：${projectName}`, 'PROJECT_NOT_FOUND');
            return found.id;
        }
        const target = projectId || this.config.defaultProjectId;
        const found = db.projects.find((p) => !p.archived && p.id === target);
        if (!found)
            throw new TaskFlowError(`清单不存在：${target}`, 'PROJECT_NOT_FOUND');
        return found.id;
    }
    validateTimeFields(dueDate, dueTime) {
        assertDate(dueDate);
        assertTime(dueTime);
        if (dueTime && !dueDate) {
            throw new TaskFlowError('设置时间时必须同时提供日期', 'MISSING_DUE_DATE');
        }
    }
    buildTask(db, input) {
        const title = cleanTitle(input.title);
        const projectId = this.resolveProjectId(db, input.projectId, input.projectName);
        this.validateTimeFields(input.dueDate, input.dueTime);
        assertDate(input.startDate);
        const now = Date.now();
        const subtasks = (input.subtasks ?? []).map((s) => ({
            id: newId('st'),
            title: cleanTitle(s),
            completed: false,
        }));
        return {
            id: newId('task'),
            title,
            ...(input.description ? { description: input.description.slice(0, 20_000) } : {}),
            projectId,
            priority: clampPriority(input.priority ?? 0),
            status: 'active',
            ...(input.dueDate ? { dueDate: input.dueDate } : {}),
            ...(input.dueTime ? { dueTime: input.dueTime } : {}),
            ...(input.startDate ? { startDate: input.startDate } : {}),
            ...(typeof input.reminderMinutes === 'number' && input.reminderMinutes >= 0
                ? { reminderMinutes: Math.min(1440, Math.floor(input.reminderMinutes)) }
                : {}),
            ...(input.recurrence ? { recurrence: normalizeRule(input.recurrence) } : {}),
            tags: cleanTags(input.tags),
            subtasks,
            estPomodoros: Math.max(1, Math.min(20, Math.floor(input.estPomodoros ?? 1))),
            completedPomodoros: 0,
            sortOrder: db.tasks.length,
            createdAt: now,
            updatedAt: now,
        };
    }
    async insertTask(db, task) {
        db.tasks.push(task);
        await this.persist();
        emitEvent(this.ctx, 'taskflow/task-created', task);
        return task;
    }
    /** 自然语言快速收集（核心体验） */
    async quickAdd(input) {
        const parsed = parseQuickAdd(input, Date.now(), this.config.timezone, this.config.reminderLeadMinutes);
        const task = await this.createTask({
            title: parsed.title,
            priority: parsed.priority,
            dueDate: parsed.dueDate,
            dueTime: parsed.dueTime,
            tags: parsed.tags,
            projectName: parsed.projectName,
            recurrence: parsed.recurrence,
            reminderMinutes: parsed.reminderMinutes,
            estPomodoros: parsed.estPomodoros,
        });
        return { task, parsed };
    }
    async createTask(input) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            return this.insertTask(db, this.buildTask(db, input));
        });
    }
    async updateTask(id, patch) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const task = db.tasks.find((t) => t.id === id && t.status !== 'trashed');
            if (!task)
                throw new TaskFlowError(`任务不存在：${id}`, 'TASK_NOT_FOUND');
            if (patch.title !== undefined)
                task.title = cleanTitle(patch.title);
            if (patch.description !== undefined)
                task.description = patch.description.slice(0, 20_000);
            if (patch.projectId !== undefined || patch.projectName !== undefined) {
                task.projectId = this.resolveProjectId(db, patch.projectId, patch.projectName);
            }
            if (patch.priority !== undefined)
                task.priority = clampPriority(patch.priority);
            if (patch.dueDate !== undefined) {
                if (patch.dueDate)
                    task.dueDate = patch.dueDate;
                else
                    delete task.dueDate;
            }
            if (patch.dueTime !== undefined) {
                if (patch.dueTime)
                    task.dueTime = patch.dueTime;
                else
                    delete task.dueTime;
            }
            if (patch.startDate !== undefined) {
                if (patch.startDate)
                    task.startDate = patch.startDate;
                else
                    delete task.startDate;
            }
            this.validateTimeFields(task.dueDate, task.dueTime);
            assertDate(task.startDate);
            if (patch.reminderMinutes !== undefined) {
                if (patch.reminderMinutes < 0)
                    delete task.reminderMinutes;
                else
                    task.reminderMinutes = Math.min(1440, Math.floor(patch.reminderMinutes));
            }
            if (patch.recurrence !== undefined) {
                if (patch.recurrence)
                    task.recurrence = normalizeRule(patch.recurrence);
                else
                    delete task.recurrence;
            }
            if (patch.tags !== undefined)
                task.tags = cleanTags(patch.tags);
            if (patch.estPomodoros !== undefined) {
                task.estPomodoros = Math.max(1, Math.min(20, Math.floor(patch.estPomodoros)));
            }
            task.updatedAt = Date.now();
            await this.persist();
            emitEvent(this.ctx, 'taskflow/task-updated', task);
            return task;
        });
    }
    /** 完成任务；若为重复任务，自动按规则生成下一实例 */
    async completeTask(id) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const task = db.tasks.find((t) => t.id === id && t.status === 'active');
            if (!task)
                throw new TaskFlowError(`未找到待完成任务：${id}`, 'TASK_NOT_FOUND');
            task.status = 'completed';
            task.completedAt = Date.now();
            task.updatedAt = task.completedAt;
            let next;
            if (task.recurrence && task.recurrence.remaining !== 0) {
                const anchor = task.dueDate || this.today();
                const nextDate = nextOccurrence(task.recurrence, anchor);
                if (nextDate) {
                    const rule = { ...task.recurrence };
                    if (typeof rule.remaining === 'number')
                        rule.remaining -= 1;
                    const now = Date.now();
                    const { completedAt: _completedAt, reminderSentKey: _reminderSentKey, ...base } = task;
                    next = {
                        ...base,
                        id: newId('task'),
                        status: 'active',
                        dueDate: nextDate,
                        recurrence: rule,
                        subtasks: task.subtasks.map((s) => ({ ...s, id: newId('st'), completed: false })),
                        completedPomodoros: 0,
                        createdAt: now,
                        updatedAt: now,
                        sortOrder: db.tasks.length,
                    };
                    if (rule.remaining === 0)
                        delete next.recurrence;
                    db.tasks.push(next);
                    emitEvent(this.ctx, 'taskflow/task-created', next);
                }
            }
            await this.persist();
            emitEvent(this.ctx, 'taskflow/task-completed', task);
            return { task, next };
        });
    }
    async deleteTask(id, permanent = false) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const index = db.tasks.findIndex((t) => t.id === id);
            if (index < 0)
                throw new TaskFlowError(`任务不存在：${id}`, 'TASK_NOT_FOUND');
            if (permanent) {
                db.tasks.splice(index, 1);
            }
            else {
                db.tasks[index].status = 'trashed';
                db.tasks[index].updatedAt = Date.now();
            }
            await this.persist();
            return { deleted: true };
        });
    }
    async queryTasks(filter = {}) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const today = this.today();
            let items = [...db.tasks];
            switch (filter.view) {
                case 'completed':
                    items = items.filter((t) => t.status === 'completed');
                    break;
                case 'trash':
                    items = items.filter((t) => t.status === 'trashed');
                    break;
                case 'today':
                    items = items.filter((t) => t.status === 'active' &&
                        (t.dueDate === today || (t.dueDate && t.dueDate < today) || t.startDate === today));
                    break;
                case 'upcoming':
                    items = items.filter((t) => t.status === 'active' && !!t.dueDate && t.dueDate >= today);
                    break;
                case 'inbox':
                    items = items.filter((t) => t.status === 'active' && t.projectId === 'inbox');
                    break;
                default:
                    items = items.filter((t) => filter.includeCompleted || t.status === 'active');
            }
            if (filter.projectId)
                items = items.filter((t) => t.projectId === filter.projectId);
            if (filter.projectName) {
                const project = db.projects.find((p) => p.name === filter.projectName);
                items = items.filter((t) => t.projectId === project?.id);
            }
            if (filter.tag) {
                const tag = filter.tag.replace(/^#/, '');
                items = items.filter((t) => t.tags.includes(tag));
            }
            if (filter.priority !== undefined) {
                items = items.filter((t) => t.priority === clampPriority(filter.priority));
            }
            if (filter.keyword) {
                const kw = filter.keyword.toLowerCase();
                items = items.filter((t) => t.title.toLowerCase().includes(kw) ||
                    (t.description ?? '').toLowerCase().includes(kw) ||
                    t.tags.some((tag) => tag.toLowerCase().includes(kw)));
            }
            if (filter.from)
                items = items.filter((t) => !!t.dueDate && t.dueDate >= filter.from);
            if (filter.to)
                items = items.filter((t) => !!t.dueDate && t.dueDate <= filter.to);
            items.sort((a, b) => {
                const dueA = a.dueDate ?? '9999-12-31';
                const dueB = b.dueDate ?? '9999-12-31';
                if (dueA !== dueB)
                    return dueA.localeCompare(dueB);
                if (a.priority !== b.priority)
                    return b.priority - a.priority;
                return a.sortOrder - b.sortOrder;
            });
            const limit = Math.min(this.config.maxListResults, filter.limit ?? this.config.maxListResults);
            return items.slice(0, Math.max(1, limit));
        });
    }
    async todayView() {
        const today = this.today();
        const active = await this.queryTasks({ view: 'all', limit: this.config.maxListResults });
        return {
            date: today,
            overdue: active.filter((t) => t.dueDate && t.dueDate < today),
            today: active.filter((t) => t.dueDate === today),
            planned: active.filter((t) => !t.dueDate && (t.priority >= 2 || t.projectId === 'inbox' || t.startDate === today)),
        };
    }
    async calendar(from, to) {
        assertDate(from);
        assertDate(to);
        if (from > to)
            throw new TaskFlowError('起始日期不能晚于结束日期', 'INVALID_RANGE');
        const items = await this.queryTasks({ from, to, limit: this.config.maxListResults });
        const result = {};
        for (const task of items) {
            if (!task.dueDate)
                continue;
            if (!result[task.dueDate])
                result[task.dueDate] = [];
            result[task.dueDate].push(task);
        }
        return result;
    }
    async projectList() {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            return db.projects.filter((p) => !p.archived).sort((a, b) => a.sortOrder - b.sortOrder);
        });
    }
    async projectCreate(name, color) {
        const clean = name.trim();
        if (!clean)
            throw new TaskFlowError('清单名不能为空', 'EMPTY_PROJECT_NAME');
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            if (db.projects.some((p) => p.name === clean && !p.archived)) {
                throw new TaskFlowError(`清单已存在：${clean}`, 'PROJECT_EXISTS');
            }
            const project = {
                id: newId('list'),
                name: clean.slice(0, 60),
                kind: 'custom',
                ...(color ? { color } : {}),
                archived: false,
                sortOrder: db.projects.length,
                createdAt: Date.now(),
            };
            db.projects.push(project);
            await this.persist();
            emitEvent(this.ctx, 'taskflow/project-created', project);
            return project;
        });
    }
    async projectRename(id, name) {
        const clean = name.trim().slice(0, 60);
        if (!clean)
            throw new TaskFlowError('清单名不能为空', 'EMPTY_PROJECT_NAME');
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const project = db.projects.find((p) => p.id === id && !p.archived);
            if (!project)
                throw new TaskFlowError(`清单不存在：${id}`, 'PROJECT_NOT_FOUND');
            project.name = clean;
            await this.persist();
            return project;
        });
    }
    async projectArchive(id) {
        if (id === 'inbox')
            throw new TaskFlowError('收件箱不可归档', 'CANNOT_ARCHIVE_INBOX');
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const project = db.projects.find((p) => p.id === id && !p.archived);
            if (!project)
                throw new TaskFlowError(`清单不存在：${id}`, 'PROJECT_NOT_FOUND');
            project.archived = true;
            await this.persist();
            return { archived: true };
        });
    }
    async subtaskAdd(taskId, title) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const task = db.tasks.find((t) => t.id === taskId && t.status === 'active');
            if (!task)
                throw new TaskFlowError(`任务不存在：${taskId}`, 'TASK_NOT_FOUND');
            task.subtasks.push({ id: newId('st'), title: cleanTitle(title), completed: false });
            task.updatedAt = Date.now();
            await this.persist();
            return task;
        });
    }
    async subtaskToggle(taskId, subtaskId, done) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const task = db.tasks.find((t) => t.id === taskId && t.status === 'active');
            if (!task)
                throw new TaskFlowError(`任务不存在：${taskId}`, 'TASK_NOT_FOUND');
            const sub = task.subtasks.find((s) => s.id === subtaskId);
            if (!sub)
                throw new TaskFlowError(`子任务不存在：${subtaskId}`, 'SUBTASK_NOT_FOUND');
            sub.completed = done ?? !sub.completed;
            task.updatedAt = Date.now();
            await this.persist();
            return task;
        });
    }
    async subtaskRemove(taskId, subtaskId) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const task = db.tasks.find((t) => t.id === taskId && t.status === 'active');
            if (!task)
                throw new TaskFlowError(`任务不存在：${taskId}`, 'TASK_NOT_FOUND');
            const index = task.subtasks.findIndex((s) => s.id === subtaskId);
            if (index < 0)
                throw new TaskFlowError(`子任务不存在：${subtaskId}`, 'SUBTASK_NOT_FOUND');
            task.subtasks.splice(index, 1);
            task.updatedAt = Date.now();
            await this.persist();
            return task;
        });
    }
    async focusStart(taskId, plannedMinutes) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            if (taskId && !db.tasks.some((t) => t.id === taskId && t.status === 'active')) {
                throw new TaskFlowError(`任务不存在：${taskId}`, 'TASK_NOT_FOUND');
            }
            const now = Date.now();
            const open = db.focusSessions.find((s) => s.endedAt === undefined);
            if (open) {
                open.endedAt = now;
                open.actualMinutes = Math.max(1, Math.round((now - open.startedAt) / 60_000));
                open.interrupted = true;
            }
            const session = {
                id: newId('focus'),
                ...(taskId ? { taskId } : {}),
                startedAt: now,
                plannedMinutes: Math.max(1, Math.min(180, Math.floor(plannedMinutes ?? this.config.pomodoroMinutes))),
                interrupted: false,
            };
            db.focusSessions.push(session);
            await this.persist();
            emitEvent(this.ctx, 'taskflow/focus-started', session);
            return session;
        });
    }
    async focusFinish(interrupted = false) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const session = [...db.focusSessions].reverse().find((s) => s.endedAt === undefined);
            if (!session)
                throw new TaskFlowError('当前没有进行中的专注时段', 'NO_ACTIVE_FOCUS');
            const now = Date.now();
            session.endedAt = now;
            session.actualMinutes = Math.max(1, Math.round((now - session.startedAt) / 60_000));
            session.interrupted = interrupted;
            if (!interrupted && session.taskId) {
                const task = db.tasks.find((t) => t.id === session.taskId && t.status === 'active');
                if (task) {
                    task.completedPomodoros += Math.max(1, Math.round(session.actualMinutes / this.config.pomodoroMinutes));
                    task.updatedAt = now;
                }
            }
            await this.persist();
            emitEvent(this.ctx, 'taskflow/focus-finished', session);
            return session;
        });
    }
    async focusList(limit = 20) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            return [...db.focusSessions].reverse().slice(0, Math.min(100, limit));
        });
    }
    async habitCreate(name, recurrence) {
        const clean = name.trim();
        if (!clean)
            throw new TaskFlowError('习惯名称不能为空', 'EMPTY_HABIT_NAME');
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const habit = {
                id: newId('habit'),
                name: clean.slice(0, 80),
                recurrence: normalizeRule(recurrence),
                checkins: [],
                createdAt: Date.now(),
                archived: false,
            };
            db.habits.push(habit);
            await this.persist();
            return habit;
        });
    }
    async habitCheckin(id, date, checked = true) {
        assertDate(date);
        const target = date || this.today();
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const habit = db.habits.find((h) => h.id === id && !h.archived);
            if (!habit)
                throw new TaskFlowError(`习惯不存在：${id}`, 'HABIT_NOT_FOUND');
            if (checked) {
                if (!habit.checkins.includes(target))
                    habit.checkins.push(target);
            }
            else {
                habit.checkins = habit.checkins.filter((d) => d !== target);
            }
            habit.checkins.sort();
            await this.persist();
            emitEvent(this.ctx, 'taskflow/habit-checkin', { habit, date: target, checked });
            return habit;
        });
    }
    async habitList() {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const today = this.today();
            return db.habits
                .filter((h) => !h.archived)
                .map((h) => ({
                ...h,
                dueToday: matchesOccurrence(h.recurrence, localDate(h.createdAt, this.config.timezone), today),
                checkedToday: h.checkins.includes(today),
            }));
        });
    }
    async briefing() {
        const today = this.today();
        const [tasks, habits, sessions] = await Promise.all([
            this.queryTasks({ view: 'all', limit: this.config.maxListResults, includeCompleted: true }),
            this.habitList(),
            this.focusList(200),
        ]);
        const active = tasks.filter((t) => t.status === 'active');
        const overdue = active.filter((t) => t.dueDate && t.dueDate < today);
        const todayTasks = active.filter((t) => t.dueDate === today);
        const completedToday = tasks.filter((t) => t.status === 'completed' && t.completedAt && localDate(t.completedAt, this.config.timezone) === today);
        const focusMinutesToday = sessions
            .filter((s) => s.endedAt && localDate(s.endedAt, this.config.timezone) === today && !s.interrupted)
            .reduce((sum, s) => sum + (s.actualMinutes ?? 0), 0);
        const habitCheckinsToday = habits.filter((h) => h.checkedToday).length;
        const pendingHabits = habits.filter((h) => !h.checkedToday).map((h) => h.name);
        return {
            date: today,
            overdueCount: overdue.length,
            todayCount: todayTasks.length,
            completedTodayCount: completedToday.length,
            activeCount: active.length,
            focusMinutesToday,
            habitCheckinsToday,
            habitPendingToday: pendingHabits.length,
            overdue,
            todayTasks,
            pendingHabits,
        };
    }
    /** 由定时器每分钟调用：返回并标记本分钟应触发的到期提醒 */
    async checkReminders(now = Date.now()) {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            const nowMinutes = wallMinutes(localDate(now, this.config.timezone), localTime(now, this.config.timezone));
            const due = [];
            for (const task of db.tasks) {
                if (task.status !== 'active' || !task.dueDate || !task.dueTime || task.reminderMinutes === undefined)
                    continue;
                const reminderMinutes = wallMinutes(task.dueDate, task.dueTime) - task.reminderMinutes;
                const key = `${task.id}@${task.dueDate}@${task.dueTime}`;
                if (nowMinutes >= reminderMinutes && nowMinutes < reminderMinutes + 2 && task.reminderSentKey !== key) {
                    task.reminderSentKey = key;
                    due.push({ task, dueAt: `${task.dueDate} ${task.dueTime}` });
                }
            }
            if (due.length)
                await this.persist();
            return due;
        });
    }
    /** 会话创建时的轻量简报（供其他插件通过事件消费） */
    async sessionBriefing() {
        return this.briefing();
    }
    /** 供未来 UI 半侧通过 RPC 调用的统一快照 */
    async snapshot() {
        return this.enqueue(async () => {
            const db = await this.ensureLoaded();
            return { db, today: this.today() };
        });
    }
    /** 插件卸载时等待所有写入完成（写操作本身已即时落盘） */
    async dispose() {
        await this.queue;
    }
}
export function upcomingDate(days, timeZone, now = Date.now()) {
    return addDays(localDate(now, timeZone), days);
}
