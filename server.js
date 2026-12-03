import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cleanUsage } from './clean-usage.js';
import { isDate } from './public/dates.js';

const { rows, quality } = cleanUsage(JSON.parse(readFileSync(
  new URL('./service-usage.json', import.meta.url), 'utf8'
)));
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/metrics.js', ['metrics.js', 'text/javascript']],
  ['/dates.js', ['dates.js', 'text/javascript']]
].map(([path, [name, type]]) => [
  path, { type: type + '; charset=utf-8', body: readFileSync(new URL('./public/' + name, import.meta.url)) }
]));

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

export const server = createServer((request, response) => {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return sendJson(response, 405, { error: 'Use GET for this endpoint.' });
  }
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  if (pathname === '/api/usage') {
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
  if (pathname === '/api/data-quality') return sendJson(response, 200, quality);
  const file = files.get(pathname);
  if (!file) return sendJson(response, 404, { error: 'Page or endpoint not found.' });
  response.writeHead(200, { 'Content-Type': file.type });
  response.end(file.body);
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, () => console.log(`Operations overview running at http://localhost:${server.address().port}`));
}
