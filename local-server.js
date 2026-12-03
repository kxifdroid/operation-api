import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dataQuality, sendJson, usage } from './usage-api.js';

const files = new Map([
  ['/', ['text/html', readFileSync(new URL('./public/index.html', import.meta.url))]],
  ['/styles.css', ['text/css', readFileSync(new URL('./public/styles.css', import.meta.url))]],
  ['/app.js', ['text/javascript', readFileSync(new URL('./public/app.js', import.meta.url))]],
  ['/metrics.js', ['text/javascript', readFileSync(new URL('./public/metrics.js', import.meta.url))]],
  ['/dates.js', ['text/javascript', readFileSync(new URL('./public/dates.js', import.meta.url))]]
].map(([path, [type, body]]) => [
  path, { type: type + '; charset=utf-8', body }
]));

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/api/usage') return usage(request, response);
  if (pathname === '/api/data-quality') return dataQuality(request, response);
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return sendJson(response, 405, { error: 'Use GET for this endpoint.' });
  }
  const file = files.get(pathname);
  if (!file) return sendJson(response, 404, { error: 'Page or endpoint not found.' });
  response.writeHead(200, { 'Content-Type': file.type });
  response.end(file.body);
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => console.log(`Operations overview running at http://localhost:${port}`));
