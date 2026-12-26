import { type Task } from './model.js';
import type { Briefing } from './store.js';
export interface TextBlock {
    type: 'text';
    text: string;
}
export declare function textBlock(text: string): TextBlock[];
export declare function formatTask(task: Task): string;
export declare function formatTaskList(tasks: Task[], heading: string): string;
export declare function formatBriefing(b: Briefing): string;
export declare function presentationMeta(kind: string, count: number, extra?: Record<string, unknown>): Record<string, unknown>;
