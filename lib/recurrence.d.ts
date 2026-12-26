import { type RecurrenceRule } from './model.js';
export declare function normalizeRule(rule: RecurrenceRule): RecurrenceRule;
/** 从锚点日期的次日开始，求下一个符合规则的日期；超出 until 返回 undefined */
export declare function nextOccurrence(rule: RecurrenceRule, anchorDate: string): string | undefined;
/** 判断某一天是否命中重复规则（用于习惯追踪、日历展开） */
export declare function matchesOccurrence(rule: RecurrenceRule, anchorDate: string, targetDate: string): boolean;
