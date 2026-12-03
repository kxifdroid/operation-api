import { isDate, shiftDate } from './dates.js';
import { compare, needsAttention, windows } from './metrics.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries(['status', 'dashboard', 'coverage', 'alert-window', 'alerts', 'filters',
  'service', 'query', 'from', 'to', 'filter-status', 'results', 'selection', 'metrics',
  'comparison-periods', 'service-rows', 'quality-summary', 'quality-coverage', 'quality-issues']
  .map(id => [id, $(id)]));
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const day = value => shortDate.format(new Date(value));
const dateRange = (from, to) => from === to ? day(to) : day(from) + '–' + day(to);
const percent = value => value.toFixed(2) + '%';
const usd = value => currency.format(value);
const milliseconds = value => number.format(value) + ' ms';
const show = (value, format) => value === null ? 'Unavailable' : format(value);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function trend(value, before, format, decimals, neutral = false) {
  if (value === null || before === null) return element('span', 'No comparison', 'trend');
  const delta = Number((value - before).toFixed(decimals));
  if (delta === 0) return element('span', '→ Steady', 'trend');
  const direction = delta > 0 ? '↑ ' : '↓ ';
  return element('span', direction + format(Math.abs(delta)),
    'trend ' + (neutral ? 'neutral' : delta > 0 ? 'worse' : 'better'));
}

function serviceButton(name) {
  const button = element('button', name, 'service-button');
  button.type = 'button';
  button.onclick = () => {
    ui.service.value = name;
    ui.query.value = '';
    render();
  };
  return button;
}

function renderAlerts(services, period) {
  ui['alert-window'].textContent = dateRange(period.weekStart, period.to) + ' vs '
    + dateRange(period.previousWeekStart, period.previousWeekEnd);
  const alerts = services.filter(entry => needsAttention(entry.metrics))
    .sort((a, b) => (b.metrics.week.errorRate - b.metrics.previousWeek.errorRate)
      - (a.metrics.week.errorRate - a.metrics.previousWeek.errorRate));
  ui.alerts.replaceChildren();
  if (!alerts.length) {
    ui.alerts.append(element('p', services.length
      ? 'No service with at least five recorded days in both weeks had an error rate rise of 0.50 percentage points or more.'
      : 'No matching services.', 'clear-alert'));
    return;
  }
  for (const entry of alerts) {
    const { week, previousWeek } = entry.metrics;
    const line = element('div', undefined, 'alert');
    const title = element('div', undefined, 'alert-title');
    title.append(serviceButton(entry.name), element('span', 'Error rate rising', 'alert-label'));
    const change = trend(week.errorRate, previousWeek.errorRate, value => value.toFixed(2) + ' pp', 2);
    const detail = element('p', percent(previousWeek.errorRate) + ' → ' + percent(week.errorRate) + ' ', 'alert-rate');
    detail.append(change);
    line.append(title, detail);
    const spikes = quality.issues.filter(issue => issue.code === 'latency_outlier'
      && issue.service === entry.name && issue.date >= period.weekStart && issue.date <= period.to);
    if (spikes.length) {
      const values = spikes.map(issue => issue.p95_ms);
      const range = values.length === 1 ? milliseconds(values[0])
        : number.format(Math.min(...values)) + '–' + milliseconds(Math.max(...values));
      line.append(element('p', 'p95 reached ' + range + ' across ' + spikes.length
        + (spikes.length === 1 ? ' flagged day' : ' flagged days') + ' · '
        + spikes.map(issue => day(issue.date)).join(', '), 'alert-detail'));
    }
    ui.alerts.append(line);
  }
}

function card(name, value, delta, description) {
  const node = element('article', undefined, 'metric');
  node.append(element('h3', name), element('p', value, 'metric-value'), delta, element('p', description, 'metric-note'));
  return node;
}

function renderMetrics(metrics, period, count) {
  const { week, previousWeek, selected, previous } = metrics;
  const selectedDates = dateRange(period.from, period.to);
  const expected = period.rangeDays * count;
  const errorNote = dateRange(period.weekStart, period.to) + ' vs '
    + dateRange(period.previousWeekStart, period.previousWeekEnd) + ' · Previous '
    + show(previousWeek.errorRate, percent);
  const costNote = selectedDates + ' · Previous ' + show(previous.cost, usd)
    + (selected.costRows < expected || previous.costRows < expected ? ' · Partial coverage' : '');
  ui.metrics.replaceChildren(
    card('Error rate', show(week.errorRate, percent),
      trend(week.errorRate, previousWeek.errorRate, value => value.toFixed(2) + ' pp', 2), errorNote),
    card('Mean daily p95', show(selected.latency, milliseconds),
      trend(selected.latency, previous.latency, milliseconds, 0),
      selectedDates + ' · ' + selected.latencyRows + '/' + expected + ' readings'),
    card('Total cost', show(selected.cost, usd), trend(selected.cost, previous.cost, usd, 2, true), costNote)
  );
}

function renderTable(services, period) {
  ui['comparison-periods'].textContent = 'Latency and cost compared with '
    + dateRange(period.previousRangeStart, period.previousRangeEnd);
  const rows = services.map(({ name, metrics }) => {
    const { week, previousWeek, selected, previous } = metrics;
    const row = element('tr');
    const heading = element('th');
    heading.scope = 'row';
    heading.append(serviceButton(name));
    row.append(heading);
    const values = [
      [show(week.errorRate, percent), trend(week.errorRate, previousWeek.errorRate, v => v.toFixed(2) + ' pp', 2)],
      [show(selected.latency, number.format), trend(selected.latency, previous.latency, milliseconds, 0)],
      [show(selected.cost, usd), trend(selected.cost, previous.cost, usd, 2, true)],
      [selected.days + ' / ' + period.rangeDays]
    ];
    if (selected.costRows < period.rangeDays || previous.costRows < period.rangeDays) {
      values[2].push(element('span', 'Partial coverage', 'trend'));
    }
    for (const [value, ...details] of values) {
      const cell = element('td');
      cell.append(element('span', value), ...details);
      row.append(cell);
    }
    return row;
  });
  ui['service-rows'].replaceChildren(...rows);
}

function renderQuality() {
  const issueLabels = {
    duplicate: 'Duplicate removed', suspect_service: 'Likely mislabel',
    unknown_latency: 'Latency unknown', invalid_cost: 'Cost excluded', invalid_row: 'Invalid row',
    missing_day: 'Missing day', latency_outlier: 'Latency spike'
  };
  ui['quality-summary'].textContent = quality.issues.length + ' findings across the dataset';
  const gaps = quality.coverage.filter(entry => entry.observedDays < entry.expectedDays);
  ui['quality-coverage'].textContent = quality.acceptedRows + ' of ' + quality.inputRows + ' rows accepted.'
    + (gaps.length ? ' ' + gaps.map(entry => entry.service + ' has ' + entry.observedDays + ' of '
      + entry.expectedDays + ' days recorded.').join(' ') : '');
  for (const issue of quality.issues) {
    let context = '';
    if (issue.code === 'suspect_service') {
      context = ' ' + number.format(issue.requests) + ' requests and p95 ' + milliseconds(issue.p95_ms) + '.';
    }
    if (issue.code === 'invalid_cost') context = ' Reported cost ' + usd(issue.reportedCost) + '.';
    if (issue.code === 'latency_outlier') {
      context = ' ' + milliseconds(issue.p95_ms) + ' vs median ' + issue.median_ms + ' ms.';
    }
    const item = element('li');
    item.append(element('strong', issueLabels[issue.code]),
      element('span', [issue.service, issue.date].filter(Boolean).join(' · '), 'issue-identity'),
      element('span', issue.message + context));
    ui['quality-issues'].append(item);
  }
}

let usage, quality;
function render() {
  const from = ui.from.value;
  const to = ui.to.value;
  const valid = isDate(from) && isDate(to) && from >= quality.from && to <= quality.to && from <= to;
  const query = ui.query.value.trim().toLowerCase();
  const services = quality.services.filter(name => (!ui.service.value || name === ui.service.value)
    && name.includes(query));
  ui['filter-status'].hidden = valid && services.length > 0;
  ui['filter-status'].textContent = valid ? 'No services match your filters.'
    : 'Choose dates within the dataset with From on or before To.';
  ui.results.hidden = !valid || !services.length;
  ui.alerts.parentElement.hidden = !valid;
  if (!valid) return;
  const period = windows(from, to);
  const ranked = services.map(name => ({ name, metrics: compare(usage.filter(row => row.service === name), period) }))
    .sort((a, b) => (b.metrics.week.errorRate ?? -1) - (a.metrics.week.errorRate ?? -1));
  renderAlerts(ranked, period);
  if (!services.length) return;
  ui.selection.textContent = services.length === 1 ? services[0] : services.length + ' services';
  renderMetrics(compare(usage.filter(row => services.includes(row.service)), period), period, services.length);
  renderTable(ranked, period);
}

function resetFilters() {
  ui.service.value = '';
  ui.query.value = '';
  ui.from.value = [quality.from, shiftDate(quality.to, -6)].sort().at(-1);
  ui.to.value = quality.to;
  render();
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Request to ' + url + ' failed (HTTP ' + response.status + ').');
  return response.json();
}

try {
  const [result, report] = await Promise.all([getJson('/api/usage'), getJson('/api/data-quality')]);
  usage = result.rows;
  quality = report;
  if (!quality.services.length) throw new Error('No accepted usage rows');
  ui.coverage.textContent = dateRange(quality.from, quality.to) + ', '
    + new Date(quality.to).getUTCFullYear() + ' · ' + quality.services.length + ' services';
  ui.coverage.title = fullDate.format(new Date(quality.from)) + ' through ' + fullDate.format(new Date(quality.to));
  for (const name of quality.services) {
    const option = element('option', name);
    option.value = name;
    ui.service.append(option);
  }
  for (const input of [ui.from, ui.to]) {
    input.min = quality.from;
    input.max = quality.to;
  }
  ui.filters.addEventListener('submit', event => event.preventDefault());
  ui.filters.addEventListener('reset', event => {
    event.preventDefault();
    resetFilters();
  });
  ui.filters.addEventListener('input', render);
  renderQuality();
  resetFilters();
  ui.status.hidden = true;
  ui.dashboard.hidden = false;
} catch (error) {
  const stage = usage && quality ? 'Unable to render the dashboard.' : 'Unable to load usage data.';
  ui.status.textContent = stage + ' ' + error.message;
  console.error(error);
}
