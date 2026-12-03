import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanUsage } from '../clean-usage.js';

const row = (overrides = {}) => ({
  date: '2026-10-12', service: 'payments-api', region: 'ap-south-1',
  requests: 92895, errors: 280, p95_ms: 167, cost_usd: 92.04, ...overrides
});

test('drops exact duplicates even when JSON key order differs', () => {
  const original = row();
  const reordered = Object.fromEntries(Object.entries(original).reverse());
  const cleaned = cleanUsage([original, reordered, row({ region: 'eu-west-1' })]);
  assert.equal(cleaned.rows.length, 2);
  assert.equal(cleaned.quality.issues.filter(issue => issue.code === 'duplicate').length, 1);
});

test('quarantines a likely mislabel without merging it into either service', () => {
  const suspect = row({ date: '2026-10-19', service: 'Payments-API', requests: 588035, p95_ms: 46 });
  const cleaned = cleanUsage([row({ date: suspect.date }), suspect]);
  assert.equal(cleaned.rows.length, 1);
  assert.equal(cleaned.rows[0].requests, 92895);
  const flag = cleaned.quality.issues.find(issue => issue.code === 'suspect_service');
  assert.equal(flag.service, 'Payments-API');
  assert.equal(flag.requests, 588035);
});

test('preserves null p95 and other values on the same row', () => {
  const original = row({ p95_ms: null });
  const cleaned = cleanUsage([original]);
  assert.deepEqual(cleaned.rows, [original]);
  assert.equal(cleaned.quality.issues[0].code, 'unknown_latency');
});

test('excludes negative cost only and normalizes numeric costs', () => {
  const original = row({ cost_usd: -130.28 });
  const cleaned = cleanUsage([original, row({ date: '2026-10-13', cost_usd: '12' })]);
  assert.deepEqual(cleaned.rows[0], { ...original, cost_usd: null });
  assert.equal(cleaned.rows[1].cost_usd, 12);
  assert.equal(cleaned.quality.issues[0].reportedCost, -130.28);
  assert.equal(original.cost_usd, -130.28);
});

test('reports the missing service day without imputing a row', () => {
  const service = 'web-gateway';
  const cleaned = cleanUsage([
    row({ service, date: '2026-10-18' }), row({ service, date: '2026-10-20' })
  ]);
  assert.deepEqual(cleaned.quality.coverage, [{ service, observedDays: 2, expectedDays: 3 }]);
  assert.equal(cleaned.rows.length, 2);
  const flag = cleaned.quality.issues.find(issue => issue.code === 'missing_day');
  assert.equal(flag.date, '2026-10-19');
  assert.equal(flag.service, service);
});
