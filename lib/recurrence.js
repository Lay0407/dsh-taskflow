import { addDays, isValidDate, weekdayOf } from './model.js';
function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
function addMonths(date, months) {
    const [y, m, d] = date.split('-').map(Number);
    const total = y * 12 + (m - 1) + months;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    const nd = Math.min(d, daysInMonth(ny, nm));
    return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}
function addYears(date, years) {
    const [y, m, d] = date.split('-').map(Number);
    const ny = y + years;
    const nd = Math.min(d, daysInMonth(ny, m));
    return `${ny}-${String(m).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}
export function normalizeRule(rule) {
    const interval = Math.max(1, Math.min(365, Math.floor(rule.interval || 1)));
    const byWeekday = rule.byWeekday
        ? Array.from(new Set(rule.byWeekday.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
        : undefined;
    return {
        freq: rule.freq,
        interval,
        ...(byWeekday && byWeekday.length ? { byWeekday } : {}),
        ...(rule.until && isValidDate(rule.until) ? { until: rule.until } : {}),
        ...(typeof rule.remaining === 'number' && rule.remaining >= 0
            ? { remaining: Math.floor(rule.remaining) }
            : {}),
    };
}
/** 从锚点日期的次日开始，求下一个符合规则的日期；超出 until 返回 undefined */
export function nextOccurrence(rule, anchorDate) {
    const r = normalizeRule(rule);
    let candidate;
    if (r.freq === 'daily') {
        candidate = addDays(anchorDate, r.interval);
    }
    else if (r.freq === 'weekly') {
        if (r.byWeekday && r.byWeekday.length) {
            // 找到锚点之后第一个命中的星期几；interval > 1 时按周步长跳过
            const anchorWeek = weekdayOf(anchorDate);
            let found;
            for (let offset = 1; offset <= 7 * r.interval; offset++) {
                const d = addDays(anchorDate, offset);
                if (!r.byWeekday.includes(weekdayOf(d)))
                    continue;
                const weekDiff = Math.floor((offset + anchorWeek) / 7);
                if (weekDiff % r.interval === 0 || r.interval === 1) {
                    found = d;
                    break;
                }
            }
            if (!found)
                return undefined;
            candidate = found;
        }
        else {
            candidate = addDays(anchorDate, 7 * r.interval);
        }
    }
    else if (r.freq === 'monthly') {
        candidate = addMonths(anchorDate, r.interval);
    }
    else {
        candidate = addYears(anchorDate, r.interval);
    }
    if (r.until && candidate > r.until)
        return undefined;
    return candidate;
}
/** 判断某一天是否命中重复规则（用于习惯追踪、日历展开） */
export function matchesOccurrence(rule, anchorDate, targetDate) {
    if (targetDate < anchorDate)
        return false;
    const r = normalizeRule(rule);
    if (r.until && targetDate > r.until)
        return false;
    if (r.freq === 'daily') {
        const [ay, am, ad] = anchorDate.split('-').map(Number);
        const [ty, tm, td] = targetDate.split('-').map(Number);
        const diff = Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
        return diff >= 0 && diff % r.interval === 0;
    }
    if (r.freq === 'weekly') {
        const [ay, am, ad] = anchorDate.split('-').map(Number);
        const [ty, tm, td] = targetDate.split('-').map(Number);
        const diffDays = Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
        const weekDiff = Math.floor((diffDays + weekdayOf(anchorDate)) / 7);
        if (weekDiff % r.interval !== 0)
            return false;
        return !r.byWeekday || r.byWeekday.length === 0 || r.byWeekday.includes(weekdayOf(targetDate));
    }
    if (r.freq === 'monthly') {
        const [ay, am] = anchorDate.split('-').map(Number);
        const [ty, tm] = targetDate.split('-').map(Number);
        const monthDiff = (ty - ay) * 12 + (tm - am);
        if (monthDiff < 0 || monthDiff % r.interval !== 0)
            return false;
        const anchorDay = Number(anchorDate.slice(8));
        return Number(targetDate.slice(8)) === Math.min(anchorDay, daysInMonth(ty, tm));
    }
    const [ay, am] = anchorDate.split('-').map(Number);
    const [ty, tm] = targetDate.split('-').map(Number);
    const yearDiff = ty - ay;
    if (yearDiff < 0 || yearDiff % r.interval !== 0 || tm !== am)
        return false;
    const anchorDay = Number(anchorDate.slice(8));
    return Number(targetDate.slice(8)) === Math.min(anchorDay, daysInMonth(ty, tm));
}
