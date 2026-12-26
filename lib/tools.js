import { defineTool } from '@deepseek-ai/dsh-tools';
import { formatBriefing, formatTask, formatTaskList, presentationMeta, textBlock } from './formatting.js';
function assertNotAborted(exec) {
    if (exec.signal.aborted) {
        throw exec.signal.reason ?? new Error('Aborted');
    }
}
/** 归一化成无损 JSON，剔除 undefined 等不可序列化字段 */
function toJsonValue(data) {
    return JSON.parse(JSON.stringify(data ?? null));
}
function envelope(kind, summary, data) {
    return { kind, summary, data: toJsonValue(data) };
}
function asEnvelope(value) {
    const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    return {
        kind: typeof v.kind === 'string' ? v.kind : 'result',
        summary: typeof v.summary === 'string' ? v.summary : '',
        data: v.data ?? null,
    };
}
const output = {
    schema: { type: 'json' },
    render: (_args, value) => textBlock(asEnvelope(value).summary),
    presentationMeta: (_args, value) => {
        const v = asEnvelope(value);
        return presentationMeta(v.kind, Array.isArray(v.data) ? v.data.length : 1, { data: v.data });
    },
};
const recurrenceParam = {
    type: 'object',
    additionalProperties: false,
    description: '重复规则：freq=daily|weekly|monthly|yearly，interval 为正整数，byWeekday 为 0(周日)~6(周六)',
    properties: {
        freq: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly'] },
        interval: { type: 'integer' },
        byWeekday: { type: 'array', items: { type: 'integer' } },
        until: { type: 'string', description: 'YYYY-MM-DD' },
        remaining: { type: 'integer', description: '剩余生成次数' },
    },
};
function toRecurrence(value) {
    if (!value || typeof value !== 'object')
        return undefined;
    return value;
}
function toTaskInput(args) {
    return {
        title: args.title,
        ...(args.description !== undefined ? { description: args.description } : {}),
        ...(args.projectId !== undefined ? { projectId: args.projectId } : {}),
        ...(args.projectName !== undefined ? { projectName: args.projectName } : {}),
        ...(args.priority !== undefined ? { priority: args.priority } : {}),
        ...(args.dueDate !== undefined ? { dueDate: args.dueDate } : {}),
        ...(args.dueTime !== undefined ? { dueTime: args.dueTime } : {}),
        ...(args.startDate !== undefined ? { startDate: args.startDate } : {}),
        ...(args.reminderMinutes !== undefined ? { reminderMinutes: args.reminderMinutes } : {}),
        ...(args.recurrence !== undefined ? { recurrence: toRecurrence(args.recurrence) } : {}),
        ...(args.tags !== undefined ? { tags: args.tags } : {}),
        ...(args.subtasks !== undefined ? { subtasks: args.subtasks } : {}),
        ...(args.estPomodoros !== undefined ? { estPomodoros: args.estPomodoros } : {}),
    };
}
function toFilter(args) {
    return {
        ...(args.view ? { view: args.view } : {}),
        ...(args.projectId !== undefined ? { projectId: args.projectId } : {}),
        ...(args.projectName !== undefined ? { projectName: args.projectName } : {}),
        ...(args.tag !== undefined ? { tag: args.tag } : {}),
        ...(args.priority !== undefined ? { priority: args.priority } : {}),
        ...(args.keyword !== undefined ? { keyword: args.keyword } : {}),
        ...(args.from !== undefined ? { from: args.from } : {}),
        ...(args.to !== undefined ? { to: args.to } : {}),
        ...(args.includeCompleted !== undefined ? { includeCompleted: args.includeCompleted } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}),
    };
}
/** 注册全部 Agent 工具；注册随插件 fiber 卸载自动撤销 */
export function registerTools(ctx, service, config) {
    // 1. 自然语言快速收集
    ctx.tools.register(defineTool({
        name: 'taskflow_quick_add',
        description: '用一句自然语言创建任务，自动解析日期、时间、优先级(!1~!3 或 高/中/低)、标签(#标签)、清单(@清单名)、重复规则、提醒与番茄数。当用户提到任何要做的事、安排、截止或“提醒我”（如“明天下午3点交周报”“周五前记得续费”），即使没说“待办/任务/添加”，也应主动调用本工具，随后简短告知已记录（标题、日期、清单），不要反问是否添加。用户说“记错了/撤销”时可配合 taskflow_task_delete 删除刚创建的任务。',
        parameters: {
            text: { type: 'string', required: true, description: '用户的原始自然语言描述' },
        },
        output,
        async execute({ text }, exec) {
            assertNotAborted(exec);
            const { task, parsed } = await service.quickAdd(text);
            const lines = [
                `已创建：${formatTask(task)}`,
                parsed.recognized.length ? `识别字段：${parsed.recognized.join(' · ')}` : '未识别到日期/优先级等结构化字段',
                `任务 ID：${task.id}`,
            ];
            return envelope('task-created', lines.join('\n'), { task, parsed });
        },
    }));
    // 2. 结构化创建
    ctx.tools.register(defineTool({
        name: 'taskflow_task_create',
        description: '按明确字段创建一个任务，适合已经确认标题、时间、清单等信息的场景',
        parameters: {
            title: { type: 'string', required: true, description: '任务标题' },
            description: { type: 'string' },
            projectId: { type: 'string' },
            projectName: { type: 'string' },
            priority: { type: 'integer', description: '0 无 / 1 低 / 2 中 / 3 高' },
            dueDate: { type: 'string', description: 'YYYY-MM-DD 本地日期' },
            dueTime: { type: 'string', description: 'HH:mm 本地时间，需同时提供 dueDate' },
            startDate: { type: 'string', description: 'YYYY-MM-DD' },
            reminderMinutes: { type: 'integer', description: '提前几分钟提醒' },
            recurrence: recurrenceParam,
            tags: { type: 'array', items: { type: 'string' } },
            subtasks: { type: 'array', items: { type: 'string' } },
            estPomodoros: { type: 'integer', description: '预计番茄数，默认 1' },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            const task = await service.createTask(toTaskInput(args));
            return envelope('task-created', `已创建：${formatTask(task)}\n任务 ID：${task.id}`, { task });
        },
    }));
    // 3. 更新任务
    ctx.tools.register(defineTool({
        name: 'taskflow_task_update',
        description: '更新已有任务的标题、日期、优先级、清单、标签、重复规则等字段；只传需要修改的字段',
        parameters: {
            id: { type: 'string', required: true, description: '任务 ID' },
            title: { type: 'string' },
            description: { type: 'string' },
            projectId: { type: 'string' },
            projectName: { type: 'string' },
            priority: { type: 'integer', description: '0 无 / 1 低 / 2 中 / 3 高' },
            dueDate: { type: 'string', description: 'YYYY-MM-DD；传空字符串可清除日期' },
            dueTime: { type: 'string', description: 'HH:mm；传空字符串可清除时间' },
            startDate: { type: 'string' },
            reminderMinutes: { type: 'integer', description: '负数可清除提醒' },
            recurrence: recurrenceParam,
            tags: { type: 'array', items: { type: 'string' } },
            estPomodoros: { type: 'integer' },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            const { id, ...patch } = args;
            const task = await service.updateTask(id, patch);
            return envelope('task-updated', `已更新：${formatTask(task)}`, { task });
        },
    }));
    // 4. 完成任务（含重复任务续期）
    ctx.tools.register(defineTool({
        name: 'taskflow_task_complete',
        description: '勾选完成任务；若任务设有重复规则，会自动按规则生成下一次实例',
        parameters: {
            id: { type: 'string', required: true, description: '任务 ID' },
        },
        output,
        async execute({ id }, exec) {
            assertNotAborted(exec);
            const { task, next } = await service.completeTask(id);
            const lines = [`已完成：${formatTask(task)}`];
            if (next)
                lines.push(`已生成下一实例：${formatTask(next)}`);
            return envelope('task-completed', lines.join('\n'), { task, next });
        },
    }));
    // 5. 删除任务
    ctx.tools.register(defineTool({
        name: 'taskflow_task_delete',
        description: '将任务移入回收站，或永久删除（permanent=true）',
        parameters: {
            id: { type: 'string', required: true },
            permanent: { type: 'boolean', description: 'true 表示永久删除，默认仅移入回收站' },
        },
        output,
        async execute({ id, permanent }, exec) {
            assertNotAborted(exec);
            const result = await service.deleteTask(id, permanent);
            return envelope('task-deleted', permanent ? '任务已永久删除' : '任务已移入回收站', result);
        },
    }));
    // 6. 查询任务
    ctx.tools.register(defineTool({
        name: 'taskflow_task_query',
        description: '按视图、清单、标签、优先级、关键词或日期区间筛选任务。用户查询某类待办（如“工作清单还有什么没做”“高优先级任务”）时调用',
        parameters: {
            view: { type: 'string', enum: ['inbox', 'today', 'upcoming', 'all', 'completed', 'trash'] },
            projectId: { type: 'string' },
            projectName: { type: 'string' },
            tag: { type: 'string' },
            priority: { type: 'integer', description: '0~3' },
            keyword: { type: 'string' },
            from: { type: 'string', description: '起始到期日 YYYY-MM-DD' },
            to: { type: 'string', description: '结束到期日 YYYY-MM-DD' },
            includeCompleted: { type: 'boolean' },
            limit: { type: 'integer', description: `返回上限，默认 ${config.maxListResults}` },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            const tasks = await service.queryTasks(toFilter(args));
            return envelope('task-list', formatTaskList(tasks, '任务'), tasks);
        },
    }));
    // 7. 今日视图
    ctx.tools.register(defineTool({
        name: 'taskflow_today',
        description: '查看今日视图：逾期任务、今日到期任务与计划中任务。用户问“今天要做什么/今天有什么安排”时主动调用',
        parameters: {},
        output,
        async execute(_args, exec) {
            assertNotAborted(exec);
            const view = await service.todayView();
            const lines = [
                `今日视图 ${view.date}`,
                formatTaskList(view.overdue, '逾期'),
                formatTaskList(view.today, '今日到期'),
                formatTaskList(view.planned, '计划中'),
            ];
            return envelope('today-view', lines.join('\n'), view);
        },
    }));
    // 8. 日历视图
    ctx.tools.register(defineTool({
        name: 'taskflow_calendar',
        description: '按日期区间聚合到期任务，用于周/月排期。用户问“这周/下周/本月安排”时主动调用',
        parameters: {
            from: { type: 'string', required: true, description: '起始日期 YYYY-MM-DD' },
            to: { type: 'string', required: true, description: '结束日期 YYYY-MM-DD' },
        },
        output,
        async execute({ from, to }, exec) {
            assertNotAborted(exec);
            const days = await service.calendar(from, to);
            const entries = Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
            const lines = entries.length
                ? entries.map(([date, tasks]) => `${date}\n${tasks.map((t) => `  ${formatTask(t)}`).join('\n')}`)
                : [`${from} ~ ${to} 无排期任务`];
            return envelope('calendar', lines.join('\n'), days);
        },
    }));
    // 9. 清单管理
    ctx.tools.register(defineTool({
        name: 'taskflow_project_manage',
        description: '列出、新建、重命名或归档清单（项目）；收件箱不可归档',
        parameters: {
            action: { type: 'string', required: true, enum: ['list', 'create', 'rename', 'archive'] },
            id: { type: 'string', description: 'rename/archive 时的清单 ID' },
            name: { type: 'string', description: 'create/rename 时的清单名称' },
            color: { type: 'string', description: '新建清单的十六进制颜色' },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            switch (args.action) {
                case 'list': {
                    const projects = await service.projectList();
                    return envelope('project-list', `清单（${projects.length}）\n${projects.map((p) => `  ${p.id}  ${p.name}${p.kind === 'inbox' ? ' [默认]' : ''}`).join('\n')}`, projects);
                }
                case 'create': {
                    if (!args.name)
                        throw new Error('创建清单需要提供 name');
                    const project = await service.projectCreate(args.name, args.color);
                    return envelope('project-created', `已创建清单：${project.name} (${project.id})`, project);
                }
                case 'rename': {
                    if (!args.id || !args.name)
                        throw new Error('重命名需要提供 id 和 name');
                    const project = await service.projectRename(args.id, args.name);
                    return envelope('project-updated', `已重命名清单：${project.name}`, project);
                }
                case 'archive': {
                    if (!args.id)
                        throw new Error('归档需要提供 id');
                    const result = await service.projectArchive(args.id);
                    return envelope('project-archived', '清单已归档', result);
                }
                default:
                    throw new Error(`未知操作：${args.action}`);
            }
        },
    }));
    // 10. 子任务管理
    ctx.tools.register(defineTool({
        name: 'taskflow_subtask_manage',
        description: '为任务添加、勾选或移除子任务',
        parameters: {
            taskId: { type: 'string', required: true },
            action: { type: 'string', required: true, enum: ['add', 'toggle', 'remove'] },
            subtaskId: { type: 'string', description: 'toggle/remove 时的子任务 ID' },
            title: { type: 'string', description: 'add 时的子任务标题' },
            done: { type: 'boolean', description: 'toggle 时指定完成状态，缺省则反转' },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            let task;
            if (args.action === 'add') {
                if (!args.title)
                    throw new Error('添加子任务需要提供 title');
                task = await service.subtaskAdd(args.taskId, args.title);
            }
            else if (args.action === 'toggle') {
                if (!args.subtaskId)
                    throw new Error('切换子任务需要提供 subtaskId');
                task = await service.subtaskToggle(args.taskId, args.subtaskId, args.done);
            }
            else if (args.action === 'remove') {
                if (!args.subtaskId)
                    throw new Error('移除子任务需要提供 subtaskId');
                task = await service.subtaskRemove(args.taskId, args.subtaskId);
            }
            else {
                throw new Error(`未知操作：${args.action}`);
            }
            return envelope('subtask-updated', formatTask(task), { task, subtasks: task.subtasks });
        },
    }));
    // 11. 番茄专注
    ctx.tools.register(defineTool({
        name: 'taskflow_focus',
        description: '开始/结束/取消番茄专注时段，或查看专注记录；完成后自动累加关联任务的番茄数。用户说“开始专注/番茄钟/专心做某事多久”或“结束/放弃专注”时调用',
        parameters: {
            action: { type: 'string', required: true, enum: ['start', 'finish', 'cancel', 'list'] },
            taskId: { type: 'string', description: 'start 时关联的任务 ID' },
            plannedMinutes: { type: 'integer', description: `start 时预计分钟数，默认 ${config.pomodoroMinutes}` },
            limit: { type: 'integer', description: 'list 时返回条数' },
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            switch (args.action) {
                case 'start': {
                    const session = await service.focusStart(args.taskId, args.plannedMinutes);
                    return envelope('focus-started', `专注已开始：${session.plannedMinutes} 分钟 (${session.id})`, session);
                }
                case 'finish': {
                    const session = await service.focusFinish(false);
                    return envelope('focus-finished', `专注完成：${session.actualMinutes} 分钟`, session);
                }
                case 'cancel': {
                    const session = await service.focusFinish(true);
                    return envelope('focus-cancelled', `专注已中断：${session.actualMinutes} 分钟`, session);
                }
                case 'list': {
                    const sessions = await service.focusList(args.limit);
                    const lines = sessions.length
                        ? sessions.map((s) => `  ${s.id}  ${s.actualMinutes ?? s.plannedMinutes} 分钟${s.interrupted ? ' [中断]' : ''}`)
                        : ['  暂无专注记录'];
                    return envelope('focus-list', `专注记录（${sessions.length}）\n${lines.join('\n')}`, sessions);
                }
                default:
                    throw new Error(`未知操作：${args.action}`);
            }
        },
    }));
    // 12. 习惯打卡
    ctx.tools.register(defineTool({
        name: 'taskflow_habit',
        description: '创建习惯、今日打卡/取消打卡，或查看习惯列表。用户说“每天/每周要做某事，帮我打卡/记个习惯”时调用',
        parameters: {
            action: { type: 'string', required: true, enum: ['create', 'checkin', 'uncheckin', 'list'] },
            id: { type: 'string', description: 'checkin/uncheckin 时的习惯 ID' },
            name: { type: 'string', description: 'create 时的习惯名称' },
            date: { type: 'string', description: '打卡日期 YYYY-MM-DD，默认今天' },
            recurrence: recurrenceParam,
        },
        output,
        async execute(args, exec) {
            assertNotAborted(exec);
            switch (args.action) {
                case 'create': {
                    if (!args.name || !args.recurrence)
                        throw new Error('创建习惯需要提供 name 与 recurrence');
                    const habit = await service.habitCreate(args.name, args.recurrence);
                    return envelope('habit-created', `已创建习惯：${habit.name}`, habit);
                }
                case 'checkin': {
                    if (!args.id)
                        throw new Error('打卡需要提供 id');
                    const habit = await service.habitCheckin(args.id, args.date, true);
                    return envelope('habit-checkin', `已打卡：${habit.name}（累计 ${habit.checkins.length} 天）`, habit);
                }
                case 'uncheckin': {
                    if (!args.id)
                        throw new Error('取消打卡需要提供 id');
                    const habit = await service.habitCheckin(args.id, args.date, false);
                    return envelope('habit-uncheckin', `已取消打卡：${habit.name}`, habit);
                }
                case 'list': {
                    const habits = await service.habitList();
                    const lines = habits.length
                        ? habits.map((h) => `  ${h.id}  ${h.name} ${h.checkedToday ? '[今日已打卡]' : '[待打卡]'}`)
                        : ['  暂无习惯'];
                    return envelope('habit-list', `习惯（${habits.length}）\n${lines.join('\n')}`, habits);
                }
                default:
                    throw new Error(`未知操作：${args.action}`);
            }
        },
    }));
    // 13. 今日简报与统计
    ctx.tools.register(defineTool({
        name: 'taskflow_briefing',
        description: '获取今日待办简报与统计（逾期、今日到期、已完成、专注时长、习惯打卡），用户问今日安排/今日总结或会话开场回顾时主动调用',
        parameters: {},
        output,
        async execute(_args, exec) {
            assertNotAborted(exec);
            const briefing = await service.briefing();
            return envelope('briefing', formatBriefing(briefing), briefing);
        },
    }));
}
