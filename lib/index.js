import { Config, resolveConfig } from './config.js';
import { TaskFlowService } from './store.js';
import { registerTools } from './tools.js';
export { Config } from './config.js';
export { TaskFlowService } from './store.js';
export { parseQuickAdd } from './quickadd.js';
export const name = 'dsh-taskflow';
export const inject = ['tools'];
function emit(ctx, event, payload) {
    const emitter = ctx;
    emitter.emit(event, payload);
}
export async function apply(ctx, config) {
    const resolved = resolveConfig(config);
    // Service seam：存储逻辑集中在一个服务中，所有工具都是薄壳
    await ctx.plugin(TaskFlowService, resolved);
    registerTools(ctx, ctx.taskflow, resolved);
    // 可选设置卡片：仅当宿主提供 dsh-settings 服务时注册命名空间
    ctx.inject(['settings'], (settingsCtx) => {
        const settings = settingsCtx.settings;
        settings.installSection(ctx, 'dsh-taskflow', Config, config, { applies: 'restart' });
    });
    // 每分钟扫描到期提醒；定时器经 ctx.effect 托管，卸载自动清理
    if (resolved.enableReminderTimer) {
        ctx.effect(() => {
            const timer = setInterval(() => {
                void ctx.taskflow
                    .checkReminders()
                    .then((due) => {
                    for (const item of due)
                        emit(ctx, 'taskflow/reminder-due', item);
                })
                    .catch(() => undefined);
            }, 60_000);
            return () => clearInterval(timer);
        });
    }
    // 会话创建时广播简报事件，供其它插件消费；不自动注入模型上下文
    if (resolved.autoBriefing) {
        ctx.on('session/created', () => {
            void ctx.taskflow
                .sessionBriefing()
                .then((briefing) => emit(ctx, 'taskflow/briefing-ready', briefing))
                .catch(() => undefined);
        });
    }
    // 等待可能残留的写入队列后再卸载
    ctx.effect(() => () => {
        void ctx.taskflow.dispose();
    });
}
