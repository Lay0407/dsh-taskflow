import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { Config, resolveConfig } from './config.js'
import { TaskFlowService } from './store.js'
import { registerTools } from './tools.js'
import { createWebPanelHandler, PANEL_MOUNT, startWebUi, type WebUiHandle } from './web.js'

export { Config } from './config.js'
export type { Config as ConfigShape } from './config.js'
export { TaskFlowService } from './store.js'
export { parseQuickAdd } from './quickadd.js'
export { PANEL_MOUNT } from './web.js'

export const name = 'dsh-taskflow'
export const inject = ['tools']

declare module '@deepseek-ai/cordis' {
  interface Context {
    taskflow: TaskFlowService
  }
}

function emit(ctx: Context, event: string, payload: unknown): void {
  const emitter = ctx as unknown as { emit: (name: string, data: unknown) => void }
  emitter.emit(event, payload)
}

/** DSH 宿主 webServer 的最小契约（@deepseek-ai/dsh-host-webserver 的可选服务） */
interface HostWebServer {
  register(route: {
    kind: 'prefix'
    path: string
    auth?: 'anonymous' | 'required' | 'deny'
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
  }): () => void
}

/** DSH 宿主 systemPrompt 的最小契约（@deepseek-ai/dsh-system-prompt 的可选服务） */
interface HostSystemPrompt {
  section(section: { name: string; order: number; text: string }): () => void
}

/** 主动捕捉引导：放在工具引导区间（100–199），每次组装按当前会话作用域注入 */
export const TASKFLOW_PROMPT_GUIDANCE = `## 任务流（待办清单）
已连接任务流插件，你可以在对话中主动帮用户管理待办，不必等用户说“添加到待办/记一下”。
- 用户提到任何要做、别忘、安排、截止或提醒的事（如“明天下午三点交周报”“周五前记得续费”“下周一开会”），即使只是顺口一提，也立即调用 taskflow_quick_add 记录，再用一句话告知已记录（标题、日期、清单）；不要反问“要不要加进待办”。
- 用户说“提醒我 / 到点叫我 / 别忘”时，创建带时间和提醒的任务；taskflow_quick_add 能识别“提醒我”，需要精确提前量时用 taskflow_task_create 的 reminderMinutes。
- 用户问“今天有什么安排 / 这周忙不忙 / 还有什么没做”时，调用 taskflow_today、taskflow_briefing 或 taskflow_calendar 查真实数据再回答，不要凭空猜测。
- 完成、改期、删除、加子任务、开始专注、习惯打卡分别使用对应的 taskflow_* 工具；用户说“记错了/撤销”时用 taskflow_task_delete。
- 纯闲聊、假设、转述他人或已经过去的事不要创建任务；确实缺少关键信息且无法合理默认时，先简短确认一句。`

export async function apply(ctx: Context, config: Config): Promise<void> {
  const resolved = resolveConfig(config)

  // Service seam：构造即向 ctx 注册 taskflow 服务（随本插件 fiber 卸载自动移除），
  // 所有工具都是薄壳；插件内部直接使用实例，避免对自身服务声明 inject 造成自依赖
  const service = new TaskFlowService(ctx, resolved)
  registerTools(ctx, service, resolved)

  // 让 Agent 主动捕捉待办：向系统提示词贡献引导段（宿主提供 systemPrompt 时生效，
  // 随插件 fiber 卸载自动撤销；不提供时不报错，工具仍可正常使用）
  if (resolved.promptGuidance) {
    ctx.inject(['systemPrompt'], (promptCtx) => {
      const systemPrompt = (promptCtx as unknown as { systemPrompt?: HostSystemPrompt }).systemPrompt
      if (!systemPrompt || typeof systemPrompt.section !== 'function') return
      promptCtx.effect(() =>
        systemPrompt.section({
          name: 'taskflow:guidance',
          order: 150,
          text: TASKFLOW_PROMPT_GUIDANCE,
        }),
      )
    })
  }

  // 可选设置卡片：0.4.0 的 settings 服务改为从 Config schema 自动生成表单，
  // 仅在宿主仍提供旧 installSection 接口时注册命名空间，避免新宿主下抛 TypeError
  ctx.inject(['settings'], (settingsCtx) => {
    const settings = (settingsCtx as unknown as {
      settings?: { installSection?: (scope: Context, ns: string, schema: unknown, current: unknown, options?: unknown) => void }
    }).settings
    if (!settings || typeof settings.installSection !== 'function') return
    settings.installSection(ctx, 'dsh-taskflow', Config, config, { applies: 'restart' })
  })

  // 每分钟扫描到期提醒；定时器经 ctx.effect 托管，卸载自动清理
  if (resolved.enableReminderTimer) {
    ctx.effect(() => {
      const timer = setInterval(() => {
        void service
          .checkReminders()
          .then((due) => {
            for (const item of due) emit(ctx, 'taskflow/reminder-due', item)
          })
          .catch(() => undefined)
      }, 60_000)
      return () => clearInterval(timer)
    })
  }

  // 会话创建时广播简报事件，供其它插件消费；不自动注入模型上下文
  if (resolved.autoBriefing) {
    ctx.on('session/created', () => {
      void service
        .sessionBriefing()
        .then((briefing) => emit(ctx, 'taskflow/briefing-ready', briefing))
        .catch(() => undefined)
    })
  }

  // 同源挂载到 DSH Web 服务：通过域名 / 远程访问（如手机浏览器）时，客户端半区
  // 从当前页面同源加载面板，不再依赖只有本机才能访问的 127.0.0.1:13090
  ctx.inject(['webServer'], (webCtx) => {
    const webServer = (webCtx as unknown as { webServer?: HostWebServer }).webServer
    if (!webServer || typeof webServer.register !== 'function') return
    const handler = createWebPanelHandler(service, resolved, {
      prefix: PANEL_MOUNT,
      rejectCrossSite: true,
    })
    webCtx.effect(() =>
      webServer.register({
        kind: 'prefix',
        path: PANEL_MOUNT,
        auth: 'required',
        handler: (req, res) => handler(req, res),
      }),
    )
  })

  // 本地 Web 面板：桌面端（Electron 自定义协议）回退入口，以及独立浏览器访问；
  // 端口已被占用时视为已有面板在运行
  if (resolved.webPanel) {
    ctx.effect(() => {
      let stopped = false
      let handle: WebUiHandle | undefined
      void startWebUi({ port: resolved.webPanelPort, config: resolved })
        .then((ui) => {
          if (stopped) {
            void ui.close()
            return
          }
          handle = ui
        })
        .catch((err: unknown) => {
          if ((err as { code?: string })?.code !== 'EADDRINUSE') {
            console.error('[dsh-taskflow] web panel failed to start:', err)
          }
        })
      return () => {
        stopped = true
        if (handle) void handle.close()
      }
    })
  }

  // 等待可能残留的写入队列后再卸载
  ctx.effect(() => () => {
    void service.dispose()
  })
}
