"""OneCryptoFeed headlines, neutral Turkish translation and original source links."""
import logging
import os
import re
import time
from pathlib import Path
import threading
from urllib.parse import urlparse

from bs4 import BeautifulSoup
from global_news_bot import GlobalNewsBot, GlobalNewsStore, parse_telegram_page, telegram_body_text, clean_wire_text, preserves_news_structure, ServiceHTTPError, failure_category

logger = logging.getLogger(__name__)


def parse_crypto_page(document):
    posts, cursor, oldest = parse_telegram_page(document, 'onecryptofeed')
    by_id = {post['id'].lower(): post for post in posts}
    for node in BeautifulSoup(document, 'html.parser').select('div[data-post]'):
        post = by_id.get(node.get('data-post', '').lower())
        body = node.select_one('.tgme_widget_message_text')
        if not post or body is None:
            continue
        # The final external text link is the publisher attribution in this feed.
        links = []
        for anchor in body.select('a[href]'):
            url = anchor.get('href', '')
            parsed = urlparse(url)
            if parsed.scheme in ('http', 'https') and parsed.hostname and parsed.hostname.lower() not in ('t.me', 'telegram.me', 'www.t.me') and not parsed.username and not parsed.password:
                links.append((anchor, url))
        if not links:
            continue
        anchor, url = links[-1]
        post['url'] = url
        post['kaynak'] = anchor.get_text(' ', strip=True) or urlparse(url).hostname
        anchor.decompose()
        post['rawText'] = telegram_body_text(body).rstrip(' \n-–—|')
    return [post for post in posts if post.get('url') and post['rawText']], cursor, oldest


class CryptoNewsStore(GlobalNewsStore):
    def __init__(self, path, model='gemini-2.5-flash'):
        super().__init__(path, model)
        self.translation_provider = None
        self.translation_error = None
        with self.connection:
            self.connection.execute('CREATE TABLE IF NOT EXISTS crypto_sources (id TEXT PRIMARY KEY, url TEXT NOT NULL, publisher TEXT NOT NULL)')

    def upsert(self, posts):
        with self.lock, self.connection:
            super().upsert(posts)
            self.connection.executemany('INSERT OR REPLACE INTO crypto_sources VALUES(?,?,?)',
                                        [(post['id'], post['url'], post['kaynak']) for post in posts])

    def snapshot(self, now=None):
        with self.lock:
            result = super().snapshot(now)
            sources = {row['id']: row for row in self.connection.execute('SELECT * FROM crypto_sources')}
            for item in result['data']:
                source = sources.get(item['id'])
                if source:
                    item.update(url=source['url'], kaynak=source['publisher'], kategori='kripto',
                                detay=item['baslik'], tarih='')
            result['data'] = [item for item in result['data'] if item.get('url')]
            result['items'] = result['data']
            result['count'] = len(result['data'])
            result['translation_provider'] = self.translation_provider
            result['translation_error'] = self.translation_error
            if self.translation_error and result['pending']:
                result['translation_state'] = 'failed'
                result['status'] = 'partial' if result['count'] else 'unavailable'
                result['success'] = bool(result['count'])
            return result

    def prune(self, now=None):
        super().prune(now)
        with self.lock, self.connection:
            self.connection.execute('DELETE FROM crypto_sources WHERE id NOT IN (SELECT id FROM global_posts)')


class CryptoNewsBot(GlobalNewsBot):
    source = 'https://t.me/s/onecryptofeed'
    channel = 'onecryptofeed'
    label = 'Kripto'
    parse_page = staticmethod(parse_crypto_page)


    def translation_available(self):
        # The backup translator needs no API key. Global news keeps its own policy.
        return True

    def _translate_google(self, text, budget):
        if time.time() < getattr(self, "_google_retry_at", 0):
            raise RuntimeError("Backup translation cooldown")
        lines = []
        for line in text.split("\n"):
            if not line.strip():
                lines.append(line)
                continue
            if budget[0] <= 0:
                raise RuntimeError("Crypto translation budget reached")
            budget[0] -= 1
            marker = re.match(r"^(\s*(?:[🔸🔹•▪●]\s*|[-–]\s+|\d+[.)]\s+))", line)
            prefix = marker[0] if marker else ""
            content = line[len(prefix):]
            # In financial headlines, rout means a sell-off, not a travel route.
            content = re.sub(r"\brout\b", "sell-off", content, flags=re.I)
            response = self.session.get("https://translate.googleapis.com/translate_a/single", params={
                "client": "gtx", "sl": "en", "tl": "tr", "dt": "t", "q": content,
            }, timeout=(3, 8))
            if response.status_code != 200:
                if response.status_code == 429:
                    try:
                        delay = max(180, min(3600, float(response.headers.get("Retry-After", "180"))))
                    except (ValueError, TypeError):
                        delay = 180
                    self._google_retry_at = time.time() + delay
                    budget[0] = 0
                raise ServiceHTTPError("Google", response.status_code)
            payload = response.json()
            segments = payload[0] if isinstance(payload, list) and payload and isinstance(payload[0], list) else []
            translated = "".join(row[0] for row in segments if isinstance(row, list) and row and isinstance(row[0], str)).strip()
            if not translated:
                raise ValueError("Empty backup translation")
            lines.append(prefix + translated.replace("\n", " "))
        return clean_wire_text("\n".join(lines))

    def translate(self, batch):
        primary = {}
        if time.time() >= getattr(self, "_gemini_retry_at", 0):
            try:
                rows = super().translate(batch)
                expected = {item["id"] for item in batch}
                if not isinstance(rows, list):
                    raise ValueError("Invalid Gemini translation list")
                for row in rows:
                    if not isinstance(row, dict) or row.get("id") not in expected or row["id"] in primary or not isinstance(row.get("text"), str):
                        raise ValueError("Invalid Gemini translation IDs")
                    primary[row["id"]] = clean_wire_text(row["text"])
            except Exception as exc:
                primary = {}
                delay = max(3600 if getattr(exc, "quota_scope", "") == "daily" else 60, min(86400, getattr(exc, "retry_after", 0))) if isinstance(exc, ServiceHTTPError) and exc.status == 429 else 180
                self._gemini_retry_at = time.time() + delay
                logger.warning("[Kripto] Birincil çeviri kullanılamadı (%s); yedek çeviri deneniyor", failure_category(exc))
        result, providers, failures = [], set(), []
        budget = [8]  # Bound backup requests per polling cycle.
        for item in batch:
            translated = primary.get(item["id"], "")
            if translated and translated.casefold() != item["text"].casefold() and preserves_news_structure(item["text"], translated):
                result.append({"id": item["id"], "text": translated})
                providers.add("gemini")
                continue
            try:
                translated = self._translate_google(item["text"], budget)
                if not translated or translated.casefold() == item["text"].casefold() or not preserves_news_structure(item["text"], translated):
                    raise ValueError("Invalid backup translation")
                result.append({"id": item["id"], "text": translated})
                providers.add("google")
            except Exception as exc:
                failures.append(failure_category(exc))
        with self.store.lock:
            self.store.translation_provider = "mixed" if len(providers) > 1 else next(iter(providers), None)
            self.store.translation_error = failures[0] if failures else None
        if not result and batch:
            raise RuntimeError("Crypto translation providers unavailable")
        return result


_store = None
_lock = threading.RLock()
_worker = None


def get_store():
    global _store
    with _lock:
        if _store is None:
            default = Path(os.environ.get('GLOBAL_NEWS_DB_PATH', str(Path(__file__).parent / '.data' / 'global-news.sqlite3'))).parent / 'crypto-news.sqlite3'
            _store = CryptoNewsStore(os.environ.get('CRYPTO_NEWS_DB_PATH', str(default)), os.environ.get('GEMINI_MODEL', 'gemini-2.5-flash'))
        return _store


def get_crypto_news_data():
    return get_store().snapshot()


def start_crypto_news_bot():
    global _worker
    with _lock:
        if _worker is not None and _worker.is_alive():
            return
        def run():
            bot = None
            while True:
                try:
                    if bot is None:
                        bot = CryptoNewsBot(get_store())
                    bot.cycle()
                    if not os.environ.get('GEMINI_API_KEY'):
                        logger.warning('[Kripto] GEMINI_API_KEY eksik; yedek çeviri kullanılıyor.')
                except Exception as exc:
                    logger.warning('[Kripto] İşçi hatası: %s', type(exc).__name__)
                threading.Event().wait(60)
        _worker = threading.Thread(target=run, daemon=True, name='crypto-news')
        _worker.start()
