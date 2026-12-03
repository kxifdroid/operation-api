import { daysBetween, shiftDate } from './dates.js';

export function within(rows, from, to) {
  return rows.filter(row => row.date >= from && row.date <= to);
}

function summarize(rows) {
  const requests = rows.reduce((total, row) => total + row.requests, 0);
  const errors = rows.reduce((total, row) => total + row.errors, 0);
  const latency = rows.filter(row => row.p95_ms !== null);
  const costs = rows.filter(row => row.cost_usd !== null);
  return {
    errorRate: requests ? 100 * errors / requests : null,
    latency: latency.length ? latency.reduce((total, row) => total + row.p95_ms, 0) / latency.length : null,
    cost: costs.length ? costs.reduce((cents, row) => cents + Math.round(row.cost_usd * 100), 0) / 100 : null,
    days: new Set(rows.map(row => row.date)).size,
    latencyRows: latency.length,
    costRows: costs.length,
    rows: rows.length
  };
}

export function windows(from, to) {
  const rangeDays = daysBetween(from, to) + 1;
  return {
    from, to, rangeDays,
    weekStart: shiftDate(to, -6),
    previousWeekStart: shiftDate(to, -13),
    previousWeekEnd: shiftDate(to, -7),
    previousRangeStart: shiftDate(from, -rangeDays),
    previousRangeEnd: shiftDate(from, -1)
  };
}

export function compare(rows, period) {
  return {
    week: summarize(within(rows, period.weekStart, period.to)),
    previousWeek: summarize(within(rows, period.previousWeekStart, period.previousWeekEnd)),
    selected: summarize(within(rows, period.from, period.to)),
    previous: summarize(within(rows, period.previousRangeStart, period.previousRangeEnd))
  };
}

export function needsAttention({ week, previousWeek }) {
  return week.days >= 5 && previousWeek.days >= 5
    && week.errorRate !== null && previousWeek.errorRate !== null
    && week.errorRate - previousWeek.errorRate >= 0.5;
}
