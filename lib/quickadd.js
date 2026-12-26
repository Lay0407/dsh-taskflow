import { addDays, localDate, weekdayOf, } from './model.js';
const WEEKDAY_MAP = {
    日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6,
};
function pad(n) {
    return String(n).padStart(2, '0');
}
function weekdayDate(base, target, nextWeek) {
    const current = weekdayOf(base);
    let delta = (target - current + 7) % 7;
    if (nextWeek) {
        delta = delta === 0 ? 7 : delta + 7;
    }
    else if (delta === 0) {
        delta = 7;
    }
    return addDays(base, delta);
}
function parseDateToken(text, today) {
    let rest = text;
    let date;
    let label;
    // 1. 绝对日期：YYYY-MM-DD / YYYY年M月D日 / M月D日 / MM-DD
    const absolute = rest.match(/(?:(\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})[日号]?/);
    if (absolute) {
        const year = absolute[1] ? Number(absolute[1]) : Number(today.slice(0, 4));
        const month = Number(absolute[2]);
        const day = Number(absolute[3]);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            const candidate = `${year}-${pad(month)}-${pad(day)}`;
            if (candidate >= today || absolute[1]) {
                date = candidate;
                label = `日期 ${candidate}`;
            }
        }
        if (date)
            rest = rest.replace(absolute[0], ' ');
    }
    // 2. 相对日期词
    if (!date) {
        const relative = [
            [/大后天/, 3, '大后天'],
            [/后天/, 2, '后天'],
            [/明天|明日/, 1, '明天'],
            [/今天|今日/, 0, '今天'],
        ];
        for (const [re, offset, name] of relative) {
            const m = rest.match(re);
            if (m) {
                date = addDays(today, offset);
                label = name === '今天' ? `日期 ${date}` : `${name} ${date}`;
                rest = rest.replace(re, ' ');
                break;
            }
        }
    }
    // 3. 周几：本周X / 下周X / 周X / 星期X
    if (!date) {
        const week = rest.match(/(本周|这周|下周|星期|周)([一二三四五六日天])/);
        if (week) {
            const target = WEEKDAY_MAP[week[2]];
            const nextWeek = week[1] === '下周';
            date = weekdayDate(today, target, nextWeek);
            label = `${week[0]} ${date}`;
            rest = rest.replace(week[0], ' ');
        }
    }
    // 4. 今晚 / 明早 / 明晚
    if (!date) {
        const partOfDay = rest.match(/(今晚|明早|明晚|今早)/);
        if (partOfDay) {
            const offset = partOfDay[0].startsWith('明') ? 1 : 0;
            date = addDays(today, offset);
            label = `${partOfDay[0]} ${date}`;
            rest = rest.replace(partOfDay[0], ' ');
        }
    }
    return { date, rest, label };
}
function parseTimeToken(text) {
    let rest = text;
    // 先匹配 "下午3点半" / "上午 9:30" / "15:00" / "晚上8点"
    const m = rest.match(/(上午|早上|清晨|中午|下午|傍晚|晚上|夜里)?\s*(\d{1,2})\s*[点:：时]\s*(\d{1,2})?\s*分?半?/);
    if (m) {
        const period = m[1];
        let hour = Number(m[2]);
        let minute = m[3] ? Number(m[3]) : 0;
        if (m[0].endsWith('半') && !m[3])
            minute = 30;
        if (minute > 59)
            minute = 0;
        if (period === '下午' || period === '傍晚' || period === '晚上' || period === '夜里') {
            if (hour < 12)
                hour += 12;
        }
        else if (period === '中午' && hour < 11) {
            hour += 12;
        }
        else if (!period && hour >= 1 && hour <= 7) {
            // 中文习惯："明天 3 点"默认下午 3 点
            hour += 12;
        }
        if (hour === 24)
            hour = 0;
        if (hour <= 23) {
            const time = `${pad(hour)}:${pad(minute)}`;
            return { time, rest: rest.replace(m[0], ' '), label: `时间 ${time}` };
        }
    }
    // 只有时段词："下午" / "晚上" / "中午" / "早上"
    const periodOnly = rest.match(/(上午|早上|清晨|中午|下午|傍晚|晚上)/);
    if (periodOnly) {
        const defaults = {
            上午: '09:00', 早上: '08:00', 清晨: '07:00', 中午: '12:00',
            下午: '15:00', 傍晚: '18:00', 晚上: '20:00',
        };
        return {
            time: defaults[periodOnly[0]],
            rest: rest.replace(periodOnly[0], ' '),
            label: `时间 ${defaults[periodOnly[0]]}`,
        };
    }
    return { rest };
}
function parseRecurrence(text) {
    let rest = text;
    let rule;
    let label;
    const everyN = rest.match(/每\s*(\d+)\s*(天|日|周|星期|个月|月|年)/);
    if (everyN) {
        const n = Math.max(1, Number(everyN[1]));
        const unit = everyN[2];
        let freq = 'daily';
        if (unit === '周' || unit === '星期')
            freq = 'weekly';
        else if (unit === '个月' || unit === '月')
            freq = 'monthly';
        else if (unit === '年')
            freq = 'yearly';
        rule = { freq, interval: n };
        label = `重复 每${n}${unit}`;
        rest = rest.replace(everyN[0], ' ');
    }
    else {
        const weekdays = rest.match(/每周([一二三四五六日天、,，\s]+)/);
        if (weekdays) {
            const days = Array.from(weekdays[1].matchAll(/[一二三四五六日天]/g))
                .map((d) => WEEKDAY_MAP[d[0]])
                .filter((d) => d !== undefined);
            rule = { freq: 'weekly', interval: 1, byWeekday: days.length ? days : undefined };
            label = `重复 每周${weekdays[1].trim()}`;
            rest = rest.replace(weekdays[0], ' ');
        }
        else if (/每天|每日/.test(rest)) {
            rule = { freq: 'daily', interval: 1 };
            label = '重复 每天';
            rest = rest.replace(/每天|每日/, ' ');
        }
        else if (/每月/.test(rest)) {
            rule = { freq: 'monthly', interval: 1 };
            label = '重复 每月';
            rest = rest.replace(/每月/, ' ');
        }
        else if (/每年/.test(rest)) {
            rule = { freq: 'yearly', interval: 1 };
            label = '重复 每年';
            rest = rest.replace(/每年/, ' ');
        }
        else if (/每周|每星期/.test(rest)) {
            rule = { freq: 'weekly', interval: 1 };
            label = '重复 每周';
            rest = rest.replace(/每周|每星期/, ' ');
        }
    }
    return { rule, rest, label };
}
/** 滴答清单风格的中文自然语言快速解析 */
export function parseQuickAdd(input, now = Date.now(), timeZone = 'Asia/Shanghai', defaultReminderMinutes = 15) {
    const today = localDate(now, timeZone);
    const recognized = [];
    let rest = input.trim();
    // 标签 #工作 #重要
    const tags = [];
    rest = rest.replace(/#([^\s#@,，;；]+)/g, (_all, tag) => {
        if (!tags.includes(tag))
            tags.push(tag);
        recognized.push(`标签 #${tag}`);
        return ' ';
    });
    // 清单 @工作 或 清单:工作
    let projectName;
    const atProject = rest.match(/@([^\s#@,，;；]+)/);
    if (atProject) {
        projectName = atProject[1];
        recognized.push(`清单 ${projectName}`);
        rest = rest.replace(atProject[0], ' ');
    }
    else {
        const colonProject = rest.match(/清单[:：]\s*([^\s,，;；]+)/);
        if (colonProject) {
            projectName = colonProject[1];
            recognized.push(`清单 ${projectName}`);
            rest = rest.replace(colonProject[0], ' ');
        }
    }
    // 优先级
    let priority = 0;
    const bang = rest.match(/!([123])/);
    if (bang) {
        priority = Number(bang[1]);
        recognized.push(`优先级 ${priority}（${['无', '低', '中', '高'][priority]}）`);
        rest = rest.replace(bang[0], ' ');
    }
    else {
        const priorityWords = [
            [/高优先级|紧急且重要|紧急|重要/, 3],
            [/中优先级/, 2],
            [/低优先级|不急/, 1],
        ];
        for (const [re, p] of priorityWords) {
            if (re.test(rest)) {
                priority = p;
                recognized.push(`优先级 ${p}（${['无', '低', '中', '高'][p]}）`);
                rest = rest.replace(re, ' ');
                break;
            }
        }
    }
    // 重复
    const recurrence = parseRecurrence(rest);
    rest = recurrence.rest;
    if (recurrence.label)
        recognized.push(recurrence.label);
    // 提醒提前量
    let reminderMinutes;
    const remind = rest.match(/(\d+)\s*(分钟|小时)前提醒|提前\s*(\d+)\s*(分钟|小时)/);
    if (remind) {
        const amount = Number(remind[1] ?? remind[3]);
        reminderMinutes = remind[2] === '小时' || remind[4] === '小时' ? amount * 60 : amount;
        recognized.push(`提前 ${reminderMinutes} 分钟提醒`);
        rest = rest.replace(remind[0], ' ');
    }
    else if (/提醒我|要提醒/.test(rest)) {
        reminderMinutes = defaultReminderMinutes;
        recognized.push(`提前 ${reminderMinutes} 分钟提醒`);
        rest = rest.replace(/提醒我|要提醒/, ' ');
    }
    // 番茄数 / 预计时长
    let estPomodoros = 1;
    const pomodoro = rest.match(/(\d+)\s*个?番茄/);
    const estimated = rest.match(/预计\s*(\d+)\s*(分钟|小时)/);
    if (pomodoro) {
        estPomodoros = Math.max(1, Math.min(20, Number(pomodoro[1])));
        recognized.push(`预计 ${estPomodoros} 个番茄`);
        rest = rest.replace(pomodoro[0], ' ');
    }
    else if (estimated) {
        const minutes = estimated[2] === '小时' ? Number(estimated[1]) * 60 : Number(estimated[1]);
        estPomodoros = Math.max(1, Math.min(20, Math.round(minutes / 25)));
        recognized.push(`预计 ${estPomodoros} 个番茄（${minutes}分钟）`);
        rest = rest.replace(estimated[0], ' ');
    }
    // 日期 + 时间
    const datePart = parseDateToken(rest, today);
    rest = datePart.rest;
    if (datePart.label)
        recognized.push(datePart.label);
    const timePart = parseTimeToken(rest);
    rest = timePart.rest;
    if (timePart.label)
        recognized.push(timePart.label);
    let dueDate = datePart.date;
    let dueTime = timePart.time;
    if (!dueDate && dueTime) {
        // 只说了时间，默认今天；若已过则顺延到明天
        dueDate = today;
        const [h, m] = dueTime.split(':').map(Number);
        const [y, mo, d] = today.split('-').map(Number);
        const dueMs = new Date(y, mo - 1, d, h, m).getTime();
        if (dueMs < now) {
            dueDate = addDays(today, 1);
            recognized.push(`日期 ${dueDate}（已过时间顺延）`);
        }
    }
    const title = rest
        .replace(/[\s]+/g, ' ')
        .replace(/^[\s,，、:：;；。\-]+|[\s,，、:：;；。\-]+$/g, '')
        .trim();
    return {
        title: title || input.trim(),
        priority,
        dueDate,
        dueTime,
        tags,
        projectName,
        recurrence: recurrence.rule,
        reminderMinutes: dueDate ? reminderMinutes : undefined,
        estPomodoros,
        recognized,
    };
}
