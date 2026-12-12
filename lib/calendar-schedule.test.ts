import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchDailySchedule, clearDailyScheduleCache, parseTradingViewSchedule, parseForexFactorySchedule } from "./calendar-schedule";

const day = "2026-12-14";
const event = { id: "1", title: "Inflation Rate MoM", country: "TR", date: "2026-12-13T21:30:00Z", actual: 9, previous: 4, forecast: 3, importance: 2 };

test("schedule uses Istanbul day and omits all release readings", () => {
  const rows = parseTradingViewSchedule({ result: [event, { ...event, id: "2", date: "2026-12-14T21:30:00Z" }] }, day);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].country, "TR");
  assert.equal(rows[0].date, event.date.replace("Z", ".000Z"));
  for (const field of ["actual", "forecast", "previous", "isCompleted"]) assert.equal(field in rows[0], false);
});

test("concurrent visits share the schedule, and no Eulerpool backend or key is used", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  let calls = 0;
  globalThis.fetch = (async input => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.hostname, "economic-calendar.tradingview.com");
    assert.equal(url.searchParams.get("from"), "2026-12-13T21:00:00.000Z");
    assert.equal(url.searchParams.has("token"), false);
    return Response.json({ result: [event] });
  }) as typeof fetch;
  try {
    const rows = await Promise.all([fetchDailySchedule(day), fetchDailySchedule(day)]);
    assert.equal(calls, 1);
    assert.equal(rows[0].source, "tradingview");
    await fetchDailySchedule(day);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});

test("healthy empty days are distinct from unavailable sources", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  globalThis.fetch = (async () => Response.json({ result: [] })) as typeof fetch;
  try { assert.deepEqual((await fetchDailySchedule(day)).events, []); }
  finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});

test("weekly backup maps currencies, rejects old weeks and drops readings", () => {
  const rows = [{ title: "CPI", country: "USD", date: "2026-12-14T08:30:00-05:00", impact: "High", forecast: "3%", previous: "2%" }];
  const parsed = parseForexFactorySchedule(rows, day);
  assert.equal(parsed[0].country, "US");
  assert.equal(parsed[0].importance, 2);
  assert.equal("forecast" in parsed[0], false);
  assert.throws(() => parseForexFactorySchedule(rows, "2026-12-21"), /requested week/);
});

test("blocked primary uses public weekly backup and reports limited coverage", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  globalThis.fetch = (async input => String(input).includes("tradingview") ? new Response("blocked", { status: 403 }) : Response.json([{ title: "CPI", country: "USD", date: "2026-12-14T08:30:00-05:00" }])) as typeof fetch;
  try {
    const result = await fetchDailySchedule(day);
    assert.equal(result.source, "forexfactory");
    assert.equal(result.degraded, true);
    assert.equal(result.events.length, 1);
  } finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});


test("upstream rate limits do not trigger a request storm", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("limited", { status: 429, headers: { "Retry-After": "180" } }); }) as typeof fetch;
  try {
    await assert.rejects(fetchDailySchedule(day));
    await assert.rejects(fetchDailySchedule(day));
    assert.equal(calls, 2); // One primary and one backup attempt, no immediate retries.
  } finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});
