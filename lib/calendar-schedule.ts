import { istanbulDay } from "./wire-text";

export interface ScheduleEvent {
  id: string;
  title: string;
  country: "TR" | "US" | "EU" | "CN" | "JP";
  date: string;
  fullDay: boolean;
  importance: number;
}
export interface DailySchedule {
  events: ScheduleEvent[];
  source: "tradingview" | "forexfactory";
  fetchedAt: string;
  stale: boolean;
  degraded: boolean;
}
const COUNTRIES = new Set(["TR", "US", "EU", "CN", "JP"]);
const CURRENCIES: Record<string, ScheduleEvent["country"]> = { USD: "US", EUR: "EU", CNY: "CN", JPY: "JP" };
const TV = "https://economic-calendar.tradingview.com/events";
const FF = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const TTL = 30 * 60 * 1000;
let cache: { day: string; value: DailySchedule; expires: number } | undefined;
const pending = new Map<string, Promise<DailySchedule>>();
let failure: { day: string; retryAt: number } | undefined;

export function parseTradingViewSchedule(payload: unknown, day: string): ScheduleEvent[] {
  if (!payload || typeof payload !== "object" || !("result" in payload) || !Array.isArray(payload.result)) throw new Error("Invalid daily schedule response");
  const rows = new Map<string, ScheduleEvent>();
  for (const row of payload.result) {
    if (!row || typeof row !== "object" || !COUNTRIES.has(row.country) || typeof row.title !== "string" || typeof row.date !== "string") continue;
    const timestamp = Date.parse(row.date);
    if (!row.title.trim() || !Number.isFinite(timestamp) || istanbulDay(timestamp) !== day) continue;
    const id = `tradingview:${row.id ?? `${row.country}:${row.date}:${row.title}`}`;
    // Deliberately copy schedule fields only. No actual, forecast or previous values.
    rows.set(id, { id, title: row.title.trim(), country: row.country, date: new Date(timestamp).toISOString(), fullDay: row.fullDay === true, importance: typeof row.importance === "number" ? row.importance : 0 });
  }
  return [...rows.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export function parseForexFactorySchedule(payload: unknown, day: string): ScheduleEvent[] {
  if (!Array.isArray(payload) || !payload.length) throw new Error("Weekly schedule is unavailable");
  const dates = payload.map(row => row && typeof row.date === "string" ? Date.parse(row.date) : NaN).filter(Number.isFinite);
  if (!dates.length) throw new Error("Weekly schedule dates are missing");
  const monday = (date: string) => {
    const d = new Date(`${date}T12:00:00+03:00`);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return istanbulDay(d.getTime());
  };
  if (monday(istanbulDay(Math.max(...dates))) !== monday(day)) throw new Error("Weekly schedule does not cover the requested week");
  const events: ScheduleEvent[] = [];
  const seen = new Set<string>();
  for (const row of payload) {
    if (!row || typeof row !== "object" || typeof row.title !== "string" || !row.title.trim() || typeof row.date !== "string") continue;
    const country = CURRENCIES[row.country], timestamp = Date.parse(row.date);
    if (!country || !Number.isFinite(timestamp) || istanbulDay(timestamp) !== day) continue;
    const id = `forexfactory:${country}:${row.date}:${row.title}`;
    if (seen.has(id)) continue;
    seen.add(id);
    events.push({ id, title: row.title.trim(), country, date: new Date(timestamp).toISOString(), fullDay: row.impact === "Holiday", importance: row.impact === "High" ? 2 : row.impact === "Medium" ? 1 : 0 });
  }
  return events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export function clearDailyScheduleCache() { cache = undefined; failure = undefined; pending.clear(); }

export async function fetchDailySchedule(day: string): Promise<DailySchedule> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00+03:00`))) throw new Error("Invalid calendar date");
  if (cache?.day === day && cache.expires > Date.now()) return cache.value;
  if (failure?.day === day && failure.retryAt > Date.now()) {
    if (cache?.day === day) return { ...cache.value, stale: true };
    throw new Error("Günlük etkinlik programına ulaşılamadı");
  }
  const existing = pending.get(day);
  if (existing) return existing;
  const load = async (): Promise<DailySchedule> => {
    const from = Date.parse(`${day}T00:00:00+03:00`);
    const url = new URL(TV);
    url.search = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(from + 86_400_000 - 1).toISOString(), countries: "TR,US,EU,CN,JP", minImportance: "-1" }).toString();
    let schedule: DailySchedule;
    let retryMs = 60_000;
    const respectRetry = (response: Response) => {
      if (response.status !== 429) return;
      const raw = response.headers.get("Retry-After");
      if (!raw) return;
      const delay = /^\d+$/.test(raw.trim()) ? Number(raw) * 1000 : Date.parse(raw) - Date.now();
      if (Number.isFinite(delay) && delay > 0) retryMs = Math.max(retryMs, delay);
    };
    try {
      const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0", Origin: "https://www.tradingview.com", Referer: "https://www.tradingview.com/" }, signal: AbortSignal.timeout(7000), next: { revalidate: 1800 } });
      respectRetry(response);
      if (!response.ok) throw new Error("Daily schedule unavailable");
      schedule = { events: parseTradingViewSchedule(await response.json(), day), source: "tradingview", fetchedAt: new Date().toISOString(), stale: false, degraded: false };
    } catch {
      try {
        const response = await fetch(FF, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000), next: { revalidate: 1800 } });
        respectRetry(response);
        if (!response.ok) throw new Error("Weekly schedule unavailable");
        schedule = { events: parseForexFactorySchedule(await response.json(), day), source: "forexfactory", fetchedAt: new Date().toISOString(), stale: false, degraded: true };
      } catch {
        failure = { day, retryAt: Date.now() + retryMs };
        if (cache?.day === day) return { ...cache.value, stale: true };
        throw new Error("Günlük etkinlik programına ulaşılamadı");
      }
    }
    failure = undefined;
    cache = { day, value: schedule, expires: Date.now() + TTL };
    return schedule;
  };
  const request = load().finally(() => pending.delete(day));
  pending.set(day, request);
  return request;
}
