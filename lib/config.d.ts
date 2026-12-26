import z from '@deepseek-ai/schemastery';
export interface Config {
    /** 数据目录；留空则使用 $DSH_HOME/taskflow 或 ~/.dsh/taskflow */
    dataDir?: string;
    /** 用于"今天/明天"与提醒判定的 IANA 时区 */
    timezone?: string;
    /** 默认清单 id */
    defaultProjectId?: string;
    /** 自然语言含"提醒我"时的默认提前提醒分钟数 */
    reminderLeadMinutes?: number;
    /** 单个番茄钟默认分钟数 */
    pomodoroMinutes?: number;
    /** 会话创建时广播今日简报事件（不注入模型上下文） */
    autoBriefing?: boolean;
    /** 查询工具默认返回上限 */
    maxListResults?: number;
    /** 是否启用到期提醒定时器 */
    enableReminderTimer?: boolean;
    /** 随插件自动启动本地 Web 面板（供 DSH 侧栏「待办」页嵌入） */
    webPanel?: boolean;
    /** 本地 Web 面板端口，默认 13090 */
    webPanelPort?: number;
}
export declare const Config: z<Config>;
export interface ResolvedConfig {
    dataDir: string;
    timezone: string;
    defaultProjectId: string;
    reminderLeadMinutes: number;
    pomodoroMinutes: number;
    autoBriefing: boolean;
    maxListResults: number;
    enableReminderTimer: boolean;
    webPanel: boolean;
    webPanelPort: number;
}
export declare function resolveConfig(config: Config): ResolvedConfig;
