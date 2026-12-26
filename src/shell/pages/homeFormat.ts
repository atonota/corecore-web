import type { HomeProblem, PendingApproval, RecentChange } from '@/api';
import type { Formatter, MessageKey, MessageValues } from '@/app/locale';

/** The translator of the current language: `useMessage()`. */
export type Translate = (key: MessageKey, values?: MessageValues) => string;

/** Writes a `YYYY-MM-DD` value with the day name in the user's locale. An unreadable value is returned as is. */
export function formatDay(value: string, format: Formatter): string {
  return format.date(value);
}

/**
 * Writes the server time, e.g. Sunday 22 November 2026 at 09:05 (Turkish UI example).
 * The Frappe value is read in the site's time zone. The time is also written in the site's time zone (IC-13).
 * If the time cannot be read, only the day is written. The shell does not make up a time.
 * A value without a time zone gets no abbreviation on a daylight saving night. The shell does not make up a time zone either.
 */
export function formatMoment(value: string, format: Formatter, m: Translate): string {
  const day = formatDay(value, format);
  const time = format.documentTime(value);
  return time ? m('shell.home.moment', { day, time }) : m('shell.home.single', { day });
}

/** The request's owner and type. Example: "<person name>: <leave type name>" (sample person 3, sample annual leave). */
export function pendingWho(item: PendingApproval, m: Translate): string {
  return m('shell.home.who', {
    person: item.employee_name ?? item.name,
    type: item.leave_type ?? m('shell.home.leaveFallback'),
  });
}

/** The request's dates, number of days and remaining leave. Missing information is omitted, not made up. */
export function pendingMeta(item: PendingApproval, format: Formatter, m: Translate): string {
  const parts: string[] = [];
  const { from_date: from, to_date: to } = item;
  if (from && to && from !== to)
    parts.push(m('shell.home.range', { from: formatDay(from, format), to: formatDay(to, format) }));
  else if (from) parts.push(m('shell.home.single', { day: formatDay(from, format) }));
  if (item.total_leave_days !== null)
    parts.push(m('shell.home.days', { n: format.number(item.total_leave_days) }));
  if (item.leave_balance !== null)
    parts.push(m('shell.home.balance', { n: format.number(item.leave_balance) }));
  return parts.join(' ');
}

export function problemText(problem: HomeProblem, m: Translate): { tag: string; text: string } {
  if (problem.kind === 'overlap') {
    // The contract provides two requests. The one starting earlier comes first.
    const [a, b] = problem.leaves;
    return {
      tag: m('shell.home.overlapTag'),
      text: m('shell.home.overlap', {
        team: problem.department,
        a: a?.name ?? '',
        b: b?.name ?? '',
      }),
    };
  }
  return {
    tag: m('shell.home.missingTag'),
    text: m('shell.home.missingJoining', { who: problem.employee_name ?? problem.employee }),
  };
}

export function recentText(change: RecentChange, m: Translate): string {
  return m(`shell.home.recent.${change.action}`, { actor: change.actor, name: change.name });
}
