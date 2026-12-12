import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/calendar/route";
import { clearDailyScheduleCache } from "./calendar-schedule";
import { istanbulDay } from "./wire-text";

test("calendar API is a keyless daily program without result columns", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  const day = istanbulDay(Date.now());
  globalThis.fetch = (async input => {
    const url = new URL(String(input));
    assert.equal(url.hostname, "economic-calendar.tradingview.com");
    return Response.json({ result: [{ id: "schedule-1", title: "Inflation Rate MoM", country: "TR", date: `${day}T01:30:00Z`, actual: 0, previous: 2, forecast: 3 }] });
  }) as typeof fetch;
  try {
    const response = await GET(new Request("https://example.com/api/calendar?diagnostics=1"));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.mode, "schedule");
    assert.equal(body.events.length, 1);
    assert.equal(body.events[0].time, "04:30");
    assert.equal(body.diagnostics.eulerpoolRequired, false);
    assert.equal(body.diagnostics.resultsTracking, false);
    for (const field of ["actual", "forecast", "previous", "isCompleted"]) assert.equal(field in body.events[0], false);
  } finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});

test("schedule API reports a real upstream outage instead of an empty success", async () => {
  const saved = globalThis.fetch;
  clearDailyScheduleCache();
  globalThis.fetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
  try {
    const response = await GET(new Request("https://example.com/api/calendar"));
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.success, false);
  } finally { globalThis.fetch = saved; clearDailyScheduleCache(); }
});
