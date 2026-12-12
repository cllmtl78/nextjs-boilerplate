"use client";

import { useEffect, useState, useSyncExternalStore, useCallback } from "react";
import { observeFeedArrivals } from "@/lib/notification-sound";
import type { TerminalHaber } from "./TerminalWorkspace";
import { isCurrentNewsItem, watchIstanbulDay } from "@/lib/news-day";
import { emptyFeedCache, mergeFeedCache, readFeedCache, subscribeFeedCache, writeFeedCache } from "@/lib/feed-cache";

export default function OfficialNews({ backendUrl, onSelect, endpoint = "official-news", feedName = "Nitter", bistStyle = false }: {
  backendUrl: string;
  bistStyle?: boolean;
  endpoint?: string;
  feedName?: string;
  onSelect: (item: TerminalHaber) => void;
}) {
  const cacheKey = `bpt_feed_${endpoint}_v1`;
  const items = useSyncExternalStore(subscribeFeedCache, useCallback(() => readFeedCache<TerminalHaber>(cacheKey), [cacheKey]), emptyFeedCache<TerminalHaber>);
  const [state, setState] = useState("starting");
  const [translationFailed, setTranslationFailed] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    let fetching = false;
    const load = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch(`${backendUrl}/api/${endpoint}`, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw new Error("Feed unavailable");
        const body = await response.json();
        if (!Array.isArray(body.data)) throw new Error("Invalid feed");
        if (!disposed) {
          const fresh: TerminalHaber[] = body.data.filter((item: TerminalHaber) => isCurrentNewsItem(item));
          observeFeedArrivals(endpoint, fresh);
          writeFeedCache(cacheKey, mergeFeedCache(readFeedCache<TerminalHaber>(cacheKey), fresh));
          setState(body.status);
          setPending(Number(body.pending) > 0);
          setTranslationFailed(body.translation_state === "failed");
        }
      } catch {
        if (!disposed) {
          writeFeedCache(cacheKey, readFeedCache<TerminalHaber>(cacheKey).filter(item => isCurrentNewsItem(item)));
          setState("unavailable");
          setTranslationFailed(false);
        }
      } finally {
        fetching = false;
      }
    };
    void load();
    const interval = setInterval(() => void load(), 15000);
    const unwatch = watchIstanbulDay(() => {
      writeFeedCache(cacheKey, readFeedCache<TerminalHaber>(cacheKey).filter(item => isCurrentNewsItem(item)));
      void load();
    });
    return () => { disposed = true; controller.abort(); clearInterval(interval); unwatch(); };
  }, [backendUrl, endpoint, cacheKey]);

  return <div className="pane-scroll flex-1 min-h-0">
    {(state === "unavailable" || state === "partial") && <p className="px-4 py-2 text-xs text-slate-500">{translationFailed ? "Haberler alındı, ancak çeviri tamamlanamadı. Yeniden deneniyor." : "Paylaşım kaynağına erişimde sorun var."}</p>}
    {items.length ? items.map(item => <button key={item.id} onClick={() => onSelect(item)}
      className={bistStyle ? "terminal-row group w-full text-left" : "block w-full text-left px-4 py-2 border-b border-white/[0.06] hover:bg-white/[0.03]"}>
      <div className={bistStyle ? "flex items-center gap-2 font-mono text-[10.5px]" : "flex items-center gap-2 text-[10px] font-mono mb-1"}>
        <span className="feed-time tabular-nums">{item.zaman}</span>
        <span className="feed-source">[{item.kaynak.toLocaleUpperCase("tr-TR")}]</span>
      </div>
      <p className={bistStyle ? "row-headline font-normal text-slate-200 group-hover:text-[#38bdf8] cursor-pointer transition text-xs leading-4" : "feed-headline text-xs leading-4 font-normal text-slate-200 line-clamp-3 whitespace-pre-line"}>{item.baslik}</p>
    </button>) : <p className="p-6 text-center text-xs font-mono text-slate-500">
      {translationFailed ? "Haber çevirisi yeniden deneniyor." : state === "starting" ? "Paylaşımlar kontrol ediliyor..." : state === "unavailable" ? `${feedName} akışına şu anda ulaşılamıyor.` : pending ? "Haberler Türkçeye çevrilmeyi bekliyor." : "Bugüne ait paylaşım bulunamadı."}
    </p>}
  </div>;
}
