import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.js';
import { TaskFlowService } from './store.js';
export { Config } from './config.js';
export type { Config as ConfigShape } from './config.js';
export { TaskFlowService } from './store.js';
export { parseQuickAdd } from './quickadd.js';
export { PANEL_MOUNT } from './web.js';
export declare const name = "dsh-taskflow";
export declare const inject: string[];
declare module '@deepseek-ai/cordis' {
    interface Context {
        taskflow: TaskFlowService;
    }
}
export declare function apply(ctx: Context, config: Config): Promise<void>;
