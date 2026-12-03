import { readFileSync } from 'node:fs';
import { cleanUsage } from './clean-usage.js';
import { isDate } from './public/dates.js';

const { rows, quality } = cleanUsage(JSON.parse(readFileSync(
  new URL('./service-usage.json', import.meta.url), 'utf8'
)));

export function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

export function usage(request, response) {
  if (!allowGet(request, response)) return;
  const { searchParams } = new URL(request.url, 'http://localhost');
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const service = searchParams.get('service') || '';
  const query = (searchParams.get('q') || '').trim().toLowerCase();
  if ((from && !isDate(from)) || (to && !isDate(to)) || (from && to && from > to)) {
    return sendJson(response, 400, { error: 'Use valid YYYY-MM-DD dates with from on or before to.' });
  }
  if (service && !quality.services.includes(service)) {
    return sendJson(response, 400, { error: 'Unknown service.' });
  }
  const matches = rows.filter(row => (!service || row.service === service)
    && (!from || row.date >= from) && (!to || row.date <= to) && row.service.includes(query));
  return sendJson(response, 200, { rows: matches });
}

export function dataQuality(request, response) {
  if (allowGet(request, response)) sendJson(response, 200, quality);
}

function allowGet(request, response) {
  if (request.method === 'GET') return true;
  response.setHeader('Allow', 'GET');
  sendJson(response, 405, { error: 'Use GET for this endpoint.' });
  return false;
}
