import z from '@deepseek-ai/schemastery';
export const Config = z.object({
    dataDir: z.string().default(''),
    timezone: z.string().default('Asia/Shanghai'),
    defaultProjectId: z.string().default('inbox'),
    reminderLeadMinutes: z.number().step(1).min(0).max(1440).default(15),
    pomodoroMinutes: z.number().step(1).min(5).max(120).default(25),
    autoBriefing: z.boolean().default(false),
    promptGuidance: z.boolean().default(true),
    maxListResults: z.number().step(1).min(1).max(200).default(50),
    enableReminderTimer: z.boolean().default(true),
    webPanel: z.boolean().default(true),
    webPanelPort: z.number().step(1).min(1).max(65535).default(13090),
});
export function resolveConfig(config) {
    const home = process.env.DSH_HOME;
    return {
        dataDir: config.dataDir || `${home || `${process.env.HOME || process.env.USERPROFILE || '.'}/.dsh`}/taskflow`,
        timezone: config.timezone || 'Asia/Shanghai',
        defaultProjectId: config.defaultProjectId || 'inbox',
        reminderLeadMinutes: config.reminderLeadMinutes ?? 15,
        pomodoroMinutes: config.pomodoroMinutes ?? 25,
        autoBriefing: config.autoBriefing ?? false,
        promptGuidance: config.promptGuidance ?? true,
        maxListResults: config.maxListResults ?? 50,
        enableReminderTimer: config.enableReminderTimer ?? true,
        webPanel: config.webPanel ?? true,
        webPanelPort: config.webPanelPort ?? 13090,
    };
}
