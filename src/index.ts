import type { Context } from '@deepseek-ai/cordis'
import { Config, resolveConfig } from './config.js'
import { TickTickService } from './store.js'
import { registerTools } from './tools.js'

export { Config } from './config.js'
export type { Config as ConfigShape } from './config.js'
export { TickTickService } from './store.js'
export { parseQuickAdd } from './quickadd.js'

export const name = 'dsh-ticktick'
export const inject = ['tools']

declare module '@deepseek-ai/cordis' {
  interface Context {
    ticktick: TickTickService
  }
}

function emit(ctx: Context, event: string, payload: unknown): void {
  const emitter = ctx as unknown as { emit: (name: string, data: unknown) => void }
  emitter.emit(event, payload)
}

export async function apply(ctx: Context, config: Config): Promise<void> {
  const resolved = resolveConfig(config)

  // Service seam：存储逻辑集中在一个服务中，所有工具都是薄壳
  await ctx.plugin(TickTickService, resolved)
  registerTools(ctx, ctx.ticktick, resolved)

  // 可选设置卡片：仅当宿主提供 dsh-settings 服务时注册命名空间
  ctx.inject(['settings'], (settingsCtx) => {
    const settings = (settingsCtx as unknown as {
      settings: { installSection: (scope: Context, ns: string, schema: unknown, current: unknown, options?: unknown) => void }
    }).settings
    settings.installSection(ctx, 'dsh-ticktick', Config, config, { applies: 'restart' })
  })

  // 每分钟扫描到期提醒；定时器经 ctx.effect 托管，卸载自动清理
  if (resolved.enableReminderTimer) {
    ctx.effect(() => {
      const timer = setInterval(() => {
        void ctx.ticktick
          .checkReminders()
          .then((due) => {
            for (const item of due) emit(ctx, 'ticktick/reminder-due', item)
          })
          .catch(() => undefined)
      }, 60_000)
      return () => clearInterval(timer)
    })
  }

  // 会话创建时广播简报事件，供其它插件消费；不自动注入模型上下文
  if (resolved.autoBriefing) {
    ctx.on('session/created', () => {
      void ctx.ticktick
        .sessionBriefing()
        .then((briefing) => emit(ctx, 'ticktick/briefing-ready', briefing))
        .catch(() => undefined)
    })
  }

  // 等待可能残留的写入队列后再卸载
  ctx.effect(() => () => {
    void ctx.ticktick.dispose()
  })
}
