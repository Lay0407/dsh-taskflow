import z from '@deepseek-ai/schemastery'

export interface Config {
  /** 数据目录；留空则使用 $DSH_HOME/taskflow 或 ~/.dsh/taskflow */
  dataDir?: string
  /** 用于"今天/明天"与提醒判定的 IANA 时区 */
  timezone?: string
  /** 默认清单 id */
  defaultProjectId?: string
  /** 自然语言含"提醒我"时的默认提前提醒分钟数 */
  reminderLeadMinutes?: number
  /** 单个番茄钟默认分钟数 */
  pomodoroMinutes?: number
  /** 会话创建时广播今日简报事件（不注入模型上下文） */
  autoBriefing?: boolean
  /** 向系统提示词贡献「主动捕捉待办」引导，让 Agent 无需用户明确指令即可记录任务 */
  promptGuidance?: boolean
  /** 查询工具默认返回上限 */
  maxListResults?: number
  /** 是否启用到期提醒定时器 */
  enableReminderTimer?: boolean
  /** 是否额外启动本机独立 Web 面板（侧栏同源路由始终启用，不依赖此项） */
  webPanel?: boolean
  /** 本机独立 Web 面板端口，默认 13090（桌面端回退地址） */
  webPanelPort?: number
}

export const Config: z<Config> = z.object({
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
})

export interface ResolvedConfig {
  dataDir: string
  timezone: string
  defaultProjectId: string
  reminderLeadMinutes: number
  pomodoroMinutes: number
  autoBriefing: boolean
  promptGuidance: boolean
  maxListResults: number
  enableReminderTimer: boolean
  webPanel: boolean
  webPanelPort: number
}

export function resolveConfig(config: Config): ResolvedConfig {
  const home = process.env.DSH_HOME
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
  }
}
