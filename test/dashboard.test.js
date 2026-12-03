import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanUsage } from '../clean-usage.js';

class Element extends EventTarget {
  value = '';
  children = [];
  hidden = false;

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = nodes;
  }

  set textContent(value) {
    this.replaceChildren(String(value));
  }

  get textContent() {
    return this.children.map(child => typeof child === 'string' ? child : child.textContent).join('');
  }
}

test('starts the dashboard with the real cost data and renders the search alert', async () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const elements = new Map([...html.matchAll(/<[a-z]+\b[^>]* id="([^"]+)"[^>]*>/g)]
    .map(([tag, id]) => [id, Object.assign(new Element(), { hidden: tag.includes(' hidden') })]));
  const find = id => elements.get(id);
  find('alerts').parentElement = new Element();
  const raw = JSON.parse(readFileSync(new URL('../service-usage.json', import.meta.url), 'utf8'));
  const { rows, quality } = cleanUsage(raw);
  const payloads = { '/api/usage': { rows }, '/api/data-quality': quality };
  const originalFetch = globalThis.fetch;
  globalThis.document = { getElementById: find, createElement: () => new Element() };
  globalThis.fetch = async path => Response.json(payloads[path]);

  try {
    await import('../public/app.js');
    assert.equal(find('dashboard').hidden, false, find('status').textContent);
    assert.match(find('metrics').textContent, /Total cost\$[\d,.]+/);
    assert.match(find('alerts').textContent, /0\.84%.*2\.70%/);
    assert.equal(find('service-rows').children.length, 8);
  } finally {
    delete globalThis.document;
    globalThis.fetch = originalFetch;
  }
});
