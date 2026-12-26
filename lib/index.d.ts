import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.js';
import { TickTickService } from './store.js';
export { Config } from './config.js';
export type { Config as ConfigShape } from './config.js';
export { TickTickService } from './store.js';
export { parseQuickAdd } from './quickadd.js';
export declare const name = "dsh-ticktick";
export declare const inject: string[];
declare module '@deepseek-ai/cordis' {
    interface Context {
        ticktick: TickTickService;
    }
}
export declare function apply(ctx: Context, config: Config): Promise<void>;
