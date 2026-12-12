import { NextResponse } from "next/server";
import { istanbulDay } from "@/lib/wire-text";
import { translateCalendarTitles } from "@/lib/translate-calendar";
import { fetchDailySchedule } from "@/lib/calendar-schedule";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  const day = istanbulDay(Date.now());
  const diagnostics = request ? new URL(request.url).searchParams.get("diagnostics") === "1" : false;
  try {
    const schedule = await fetchDailySchedule(day);
    const titles = await translateCalendarTitles(schedule.events.map(event => event.title));
    const events = schedule.events.map(event => ({
      ...event, originalTitle: event.title, title: titles.get(event.title) || event.title,
      timestamp: Date.parse(event.date),
      time: event.fullDay ? "Gün boyu" : new Date(event.date).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hour12: false }),
    }));
    return NextResponse.json({ success: true, mode: "schedule", date: day, source: schedule.source, fetchedAt: schedule.fetchedAt,
      count: events.length, events, stale: schedule.stale, degraded: schedule.degraded,
      ...(diagnostics ? { diagnostics: { mode: "schedule", upstreamRows: schedule.events.length, resultsTracking: false, eulerpoolRequired: false } } : {}),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, mode: "schedule", date: day, count: 0, events: [], error: "Günlük takvim programı alınamadı. Yeniden deneniyor." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
