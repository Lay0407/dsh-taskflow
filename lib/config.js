import z from '@deepseek-ai/schemastery';
export const Config = z.object({
    dataDir: z.string().default(''),
    timezone: z.string().default('Asia/Shanghai'),
    defaultProjectId: z.string().default('inbox'),
    reminderLeadMinutes: z.number().step(1).min(0).max(1440).default(15),
    pomodoroMinutes: z.number().step(1).min(5).max(120).default(25),
    autoBriefing: z.boolean().default(false),
    maxListResults: z.number().step(1).min(1).max(200).default(50),
    enableReminderTimer: z.boolean().default(true),
});
export function resolveConfig(config) {
    const home = process.env.DSH_HOME;
    return {
        dataDir: config.dataDir || `${home || `${process.env.HOME || process.env.USERPROFILE || '.'}/.dsh`}/ticktick`,
        timezone: config.timezone || 'Asia/Shanghai',
        defaultProjectId: config.defaultProjectId || 'inbox',
        reminderLeadMinutes: config.reminderLeadMinutes ?? 15,
        pomodoroMinutes: config.pomodoroMinutes ?? 25,
        autoBriefing: config.autoBriefing ?? false,
        maxListResults: config.maxListResults ?? 50,
        enableReminderTimer: config.enableReminderTimer ?? true,
    };
}
