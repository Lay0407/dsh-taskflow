import { randomUUID } from 'node:crypto';
export function newId(prefix) {
    return `${prefix}_${randomUUID().slice(0, 12)}`;
}
export function createDatabase(now = Date.now()) {
    return {
        version: 1,
        tasks: [],
        projects: [
            {
                id: 'inbox',
                name: '收件箱',
                kind: 'inbox',
                archived: false,
                sortOrder: 0,
                createdAt: now,
            },
        ],
        habits: [],
        focusSessions: [],
        updatedAt: now,
    };
}
/** 按指定时区取本地日期 YYYY-MM-DD */
export function localDate(now, timeZone = 'Asia/Shanghai') {
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(new Date(now));
        const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
        return `${get('year')}-${get('month')}-${get('day')}`;
    }
    catch {
        const d = new Date(now);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
}
export function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function isValidTime(value) {
    if (!/^\d{2}:\d{2}$/.test(value))
        return false;
    const [h, m] = value.split(':').map(Number);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}
export function addDays(date, days) {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
/** 返回 0=周日 ... 6=周六 */
export function weekdayOf(date) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function priorityLabel(priority) {
    return ['无', '低', '中', '高'][priority] ?? '无';
}
export function clampPriority(value) {
    if (value <= 0)
        return 0;
    if (value >= 3)
        return 3;
    return Math.round(value);
}
