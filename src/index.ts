import type { Context } from '@deepseek-ai/cordis'
import { Config, resolveConfig } from './config.js'
import { TaskFlowService } from './store.js'
import { registerTools } from './tools.js'
import { startWebUi, type WebUiHandle } from './web.js'

export { Config } from './config.js'
export type { Config as ConfigShape } from './config.js'
export { TaskFlowService } from './store.js'
export { parseQuickAdd } from './quickadd.js'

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

export async function apply(ctx: Context, config: Config): Promise<void> {
  const resolved = resolveConfig(config)

  // Service seam：构造即向 ctx 注册 taskflow 服务（随本插件 fiber 卸载自动移除），
  // 所有工具都是薄壳；插件内部直接使用实例，避免对自身服务声明 inject 造成自依赖
  const service = new TaskFlowService(ctx, resolved)
  registerTools(ctx, service, resolved)

  // 可选设置卡片：仅当宿主提供 dsh-settings 服务时注册命名空间
  ctx.inject(['settings'], (settingsCtx) => {
    const settings = (settingsCtx as unknown as {
      settings: { installSection: (scope: Context, ns: string, schema: unknown, current: unknown, options?: unknown) => void }
    }).settings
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

  // 本地 Web 面板：供 DSH 侧栏「待办」页嵌入；端口已被占用时视为已有面板在运行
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
