import { daysBetween, isDate, shiftDate } from './public/dates.js';

const fields = ['date', 'service', 'region', 'requests', 'errors', 'p95_ms', 'cost_usd'];
const serviceName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonnegative = value => Number.isFinite(value) && value >= 0;

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function cleanUsage(input) {
  const rows = [];
  const issues = [];
  const seen = new Set();
  const dates = new Set();
  const addIssue = (code, row, message, details = {}) => {
    issues.push({ code, date: row.date, service: row.service, message, ...details });
  };

  for (const source of input) {
    const row = source ?? {};
    if (isDate(row.date)) dates.add(row.date);
    const key = JSON.stringify(fields.map(field => [typeof row[field], row[field]]));
    if (seen.has(key)) {
      addIssue('duplicate', row, 'Dropped an exact duplicate row.');
      continue;
    }
    seen.add(key);

    if (!isDate(row.date) || typeof row.service !== 'string' || !row.service.trim()
      || typeof row.region !== 'string' || !row.region.trim()
      || !Number.isSafeInteger(row.requests) || !Number.isSafeInteger(row.errors)
      || row.requests < 0 || row.errors < 0 || row.errors > row.requests) {
      addIssue('invalid_row', row, 'Excluded a row with invalid identity or request counts.');
      continue;
    }
    // A label variant may describe a different service. Keep the evidence for review.
    if (!serviceName.test(row.service)) {
      addIssue('suspect_service', row, 'Excluded a likely mislabel. Service assignment requires confirmation.', {
        requests: row.requests, p95_ms: row.p95_ms, region: row.region, cost_usd: row.cost_usd
      });
      continue;
    }
    const p95 = nonnegative(row.p95_ms) ? row.p95_ms : null;
    if (p95 === null) addIssue('unknown_latency', row, 'Kept usage and cost. Latency is unavailable.');

    const cost = typeof row.cost_usd === 'number'
      || (typeof row.cost_usd === 'string' && row.cost_usd.trim()) ? Number(row.cost_usd) : NaN;
    if (!nonnegative(cost)) {
      addIssue('invalid_cost', row, 'Kept usage and latency. Excluded the invalid cost from totals.', {
        reportedCost: row.cost_usd
      });
    }
    rows.push({
      date: row.date, service: row.service, region: row.region,
      requests: row.requests, errors: row.errors, p95_ms: p95,
      cost_usd: nonnegative(cost) ? cost : null
    });
  }

  const calendar = [...dates].sort();
  const from = calendar[0] ?? null;
  const to = calendar.at(-1) ?? null;
  const expectedDays = from ? daysBetween(from, to) + 1 : 0;
  const services = [...new Set(rows.map(row => row.service))].sort();
  const coverage = services.map(service => {
    const serviceRows = rows.filter(row => row.service === service);
    const observed = new Set(serviceRows.map(row => row.date));
    for (let offset = 0; offset < expectedDays; offset++) {
      const date = shiftDate(from, offset);
      if (!observed.has(date)) {
        addIssue('missing_day', { service, date }, 'No row for this service and date.');
      }
    }
    const latencies = serviceRows.map(row => row.p95_ms).filter(value => value !== null);
    if (latencies.length >= 7) {
      const baseline = median(latencies);
      for (const row of serviceRows) {
        if (baseline > 0 && row.p95_ms >= 3 * baseline) {
          addIssue('latency_outlier', row, 'Retained a p95 reading at least 3× the service median.', {
            p95_ms: row.p95_ms, median_ms: baseline
          });
        }
      }
    }
    return { service, observedDays: observed.size, expectedDays };
  });

  return {
    rows,
    quality: { inputRows: input.length, acceptedRows: rows.length, from, to, services, coverage, issues }
  };
}
