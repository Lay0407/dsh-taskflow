import type { Context } from '@deepseek-ai/cordis';
import type { ResolvedConfig } from './config.js';
import type { Priority } from './model.js';
import { TaskFlowService } from './store.js';
/** 注册全部 Agent 工具；注册随插件 fiber 卸载自动撤销 */
export declare function registerTools(ctx: Context, service: TaskFlowService, config: ResolvedConfig): void;
export type { Priority };
