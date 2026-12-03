# Operations overview

A morning dashboard for 30 days of usage from eight services. It opens on the latest seven days available in the supplied October 2026 snapshot.

## Run locally

Use Node.js 20 or later. Run `npm start` and open [http://localhost:3000](http://localhost:3000). The server uses Node's built-in HTTP module, so startup needs no install, build, configuration or external service.

Run `npm test` for the five cleaning tests and the dashboard startup regression test.

Set the `PORT` environment variable before running `npm start` if port 3000 is occupied.

Vercel serves `public/` directly and runs the two functions in `api/`. The local server and Vercel functions share the same API handlers.

| Endpoint | Response |
| --- | --- |
| `GET /api/usage` | Cleaned rows in `{ rows }`. Optional `service` is an exact canonical name, `q` is a case-insensitive service substring, and `from` and `to` are inclusive ISO dates. |
| `GET /api/data-quality` | Source and accepted row counts, snapshot bounds, canonical services, coverage and findings. |

`clean-usage.js` transforms the unchanged `service-usage.json` at startup. The browser fetches the small cleaned snapshot once and recalculates when a filter changes. The API also supports filters for direct callers.

## Data audit

The source contains 241 rows. The cleaner accepts 239 rows for eight services across October 1–30.

| Finding | Handling |
| --- | --- |
| Exact `payments-api` duplicate on Oct 12 | Kept one copy. |
| `Payments-API` on Oct 19 | Quarantined the whole row. Its 588,035 requests and 46 ms p95 resemble the `web-gateway` medians of 583,390 requests and 44 ms. The canonical `payments-api` already has an Oct 19 row. The flag preserves the suspect row's identity and key values for review. |
| Null p95 for `media-resize` on Oct 5 and `auth-api` on Oct 15 | Kept both rows. Latency remains null and contributes no reading to the mean. |
| `search` cost of −$130.28 on Oct 9 | Set cleaned cost to null and flag the original amount. Requests, errors and p95 still count. |
| `web-gateway` missing Oct 19 | Reported 29 of 30 days. Left the gap unfilled. |
| Three integer costs and 238 decimal-form costs in the raw JSON | Both forms are JavaScript numbers. The cleaner explicitly converts numeric input and rejects invalid cost values. Totals add integer cents. |
| Five `search` latency outliers on Oct 26–30 | Retained 1,019, 1,102, 1,171, 1,252 and 1,389 ms. Each is at least 3× the service median of 259.5 ms. The same rule checks every service with at least seven p95 readings. |

The audit also checked row fields, request/error bounds, coverage, and whether requests or positive cost were at least 3× or below one-third of the service median. It found no additional anomalies under those checks. Confirm the source identity before assigning the quarantined row or filling the gateway gap. The latency spike coincides with rising errors, so it stays visible as an operational signal.

## Morning decisions

- **Error rate** is total errors divided by total requests. It compares the seven calendar days ending on **To** with the preceding seven days. The first seven days of `search` averaged 0.63% by this calculation. The latest comparison is 2.70% versus 0.84%, up 1.85 percentage points using unrounded rates.
- **Mean daily p95** shows whether tail latency is moving and includes the number of available readings. It averages the supplied daily p95 values, since calculating a combined p95 requires request-level timings or mergeable histograms.
- **Total cost** sums available costs in USD. Cost and latency follow **From** and **To** and compare with the equally long preceding range. The dashboard marks partial cost comparisons so a missing reading is visible alongside the trend.
- **Needs attention** ranks matching services by the increase in error rate. A service appears when the increase reaches 0.50 percentage points with at least five recorded days in both weeks. Recent flagged p95 readings provide context.

## Scope

The API, dashboard, service/date filters, search, data-quality panel and tests are included. With more time, I would add a daily drill-down so an operator could inspect the request volume, error rate and p95 behind a flagged date.
