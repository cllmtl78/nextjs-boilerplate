import unittest
from unittest.mock import Mock, patch
import requests
from datetime import datetime
from crypto_news_bot import CryptoNewsStore, CryptoNewsBot, parse_crypto_page
from global_news_bot import TR, GlobalNewsBot, ServiceHTTPError

NOW = datetime(2026, 11, 7, 16, tzinfo=TR)


def page(body, date='2026-11-07T10:00:00Z'):
    return f'''<div data-post="onecryptofeed/123"><div class="tgme_widget_message_text">{body}</div><time datetime="{date}"></time></div>'''


class CryptoTests(unittest.TestCase):
    def setUp(self):
        self.store = CryptoNewsStore(':memory:')

    def tearDown(self):
        self.store.close()

    def test_publisher_link_is_metadata_not_translation_input(self):
        posts, cursor, oldest = parse_crypto_page(page('Treasury cuts off MEXC - <a href="https://www.theblock.co/news/123">The Block</a>'))
        self.assertEqual(posts[0]['rawText'], 'Treasury cuts off MEXC')
        self.assertEqual(posts[0]['kaynak'], 'The Block')
        self.assertEqual(posts[0]['url'], 'https://www.theblock.co/news/123')
        self.assertEqual(cursor, 123)
        self.assertIsNotNone(oldest)

    def test_unsafe_and_telegram_only_links_not_published(self):
        for link in ['javascript:alert(1)', 'https://t.me/advert', 'https://user:pass@example.com/news']:
            self.assertEqual(parse_crypto_page(page(f'News - <a href="{link}">Link</a>'))[0], [])

    def test_translation_cache_link_dedup_and_daily_reset(self):
        posts, _, _ = parse_crypto_page(page('Market news - <a href="https://example.com/article">Publisher</a>'))
        self.store.upsert(posts)
        self.store.upsert(posts)
        self.assertEqual(len(self.store.pending(NOW)), 1)
        self.assertEqual(self.store.snapshot(NOW)['count'], 0)
        batch = self.store.pending(NOW)
        self.store.save_translations(batch, [{'id': posts[0]['id'], 'text': 'Piyasa haberi'}])
        snapshot = self.store.snapshot(NOW)
        self.assertEqual(snapshot['count'], 1)
        self.assertEqual(snapshot['data'][0]['url'], 'https://example.com/article')
        self.assertEqual(snapshot['data'][0]['baslik'], 'Piyasa haberi')
        self.assertEqual(self.store.pending(NOW), [])
        self.assertEqual(self.store.snapshot(datetime(2026,11,8,tzinfo=TR))['count'], 0)

    def test_rate_limit_keeps_pending_and_prior_translations(self):
        from global_news_bot import ServiceHTTPError
        self.store.rate_limited(ServiceHTTPError('Gemini',429,retry_after=60))
        self.assertEqual(self.store.snapshot(NOW)['translation_state'], 'rate_limited')


    def batch(self):
        posts, _, _ = parse_crypto_page(page('Market news - <a href="https://example.com/article">Publisher</a>'))
        self.store.upsert(posts)
        return self.store.pending(NOW)

    def google_response(self, text):
        return Mock(status_code=200, json=lambda: [[[text, "Market news", None, None]]])

    def test_valid_gemini_translation_never_calls_backup(self):
        batch = self.batch()
        session = Mock()
        bot = CryptoNewsBot(self.store, session=session)
        with patch.object(GlobalNewsBot, 'translate', return_value=[{'id': batch[0]['id'], 'text': 'Piyasa haberi'}]):
            self.assertEqual(bot.translate(batch)[0]['text'], 'Piyasa haberi')
        session.get.assert_not_called()
        self.assertEqual(self.store.translation_provider, 'gemini')

    def test_backup_clears_pending_and_preserves_publisher_url(self):
        batch = self.batch()
        session = Mock()
        session.get.return_value = self.google_response('Piyasa haberi')
        bot = CryptoNewsBot(self.store, session=session)
        with patch.object(GlobalNewsBot, 'translate', side_effect=requests.Timeout()):
            result = bot.translate(batch)
        self.store.save_translations(batch, result)
        self.store.record_collection()
        snapshot = self.store.snapshot(NOW)
        self.assertEqual(snapshot['pending'], 0)
        self.assertEqual(snapshot['count'], 1)
        self.assertEqual(snapshot['translation_provider'], 'google')
        self.assertEqual(snapshot['data'][0]['url'], 'https://example.com/article')
        self.assertEqual(snapshot['data'][0]['kaynak'], 'Publisher')
        self.assertEqual(session.get.call_args.kwargs['params']['tl'], 'tr')

    def test_invalid_gemini_ids_use_backup_without_misattributing_news(self):
        batch = self.batch()
        session = Mock()
        session.get.return_value = self.google_response('Doğru haber çevirisi')
        with patch.object(GlobalNewsBot, 'translate', return_value=[{'id': 'wrong-news', 'text': 'Yanlış'}]):
            result = CryptoNewsBot(self.store, session=session).translate(batch)
        self.assertEqual(result, [{'id': batch[0]['id'], 'text': 'Doğru haber çevirisi'}])

    def test_rate_limited_gemini_is_not_hammered_while_backup_works(self):
        batch = self.batch()
        session = Mock()
        session.get.return_value = self.google_response('Piyasa haberi')
        bot = CryptoNewsBot(self.store, session=session)
        with patch.object(GlobalNewsBot, 'translate', side_effect=ServiceHTTPError('Gemini', 429, retry_after=120)) as primary:
            bot.translate(batch)
            bot.translate(batch)
        self.assertEqual(primary.call_count, 1)
        self.assertEqual(session.get.call_count, 2)

    def test_total_translation_failure_is_not_an_endless_healthy_pending_state(self):
        batch = self.batch()
        session = Mock()
        session.get.return_value = Mock(status_code=503)
        bot = CryptoNewsBot(self.store, session=session)
        with patch.object(GlobalNewsBot, 'translate', side_effect=requests.Timeout()), self.assertRaises(RuntimeError):
            bot.translate(batch)
        self.store.record_collection()
        snapshot = self.store.snapshot(NOW)
        self.assertEqual(snapshot['count'], 0)
        self.assertEqual(snapshot['translation_state'], 'failed')
        self.assertEqual(snapshot['status'], 'unavailable')
        self.assertNotIn('Market news', str(snapshot['data']))

    def test_backup_keeps_paragraphs_and_bullet_markers(self):
        session = Mock()
        session.get.side_effect = [self.google_response('Başlık'), self.google_response('İlk madde')]
        bot = CryptoNewsBot(self.store, session=session)
        result = bot._translate_google('Headline\n\n🔸 First item', [8])
        self.assertEqual(result, 'Başlık\n\n🔸 İlk madde')

    def test_unchanged_gemini_text_is_retried_with_backup(self):
        batch = self.batch()
        session = Mock()
        session.get.return_value = self.google_response('Piyasa haberi')
        with patch.object(GlobalNewsBot, 'translate', return_value=[{'id': batch[0]['id'], 'text': batch[0]['text']}]):
            rows = CryptoNewsBot(self.store, session=session).translate(batch)
        self.assertEqual(rows[0]['text'], 'Piyasa haberi')

    def test_backup_rate_limit_stops_requests_during_cooldown(self):
        session = Mock()
        session.get.return_value = Mock(status_code=429, headers={'Retry-After': '180'})
        bot = CryptoNewsBot(self.store, session=session)
        with self.assertRaises(ServiceHTTPError):
            bot._translate_google('Market news', [8])
        with self.assertRaises(RuntimeError):
            bot._translate_google('Another headline', [8])
        self.assertEqual(session.get.call_count, 1)

    def test_older_pending_news_publish_alongside_a_newer_translation(self):
        posts = []
        for number in range(1, 5):
            body = f'Market headline {number} - <a href="https://example.com/article/{number}">Publisher</a>'
            posts.extend(parse_crypto_page(page(body).replace('onecryptofeed/123', f'onecryptofeed/{number}'))[0])
        self.store.upsert(posts)
        self.store.save_translations([item for item in self.store.pending(NOW) if item['id'].endswith('/4')], [{'id': 'onecryptofeed/4', 'text': 'Yeni haber çevrildi'}])
        batch = self.store.pending(NOW)
        self.assertEqual(len(batch), 3)
        session = Mock()
        session.get.return_value = self.google_response('Önceki haber çevrildi')
        with patch.object(GlobalNewsBot, 'translate', side_effect=requests.Timeout()):
            translations = CryptoNewsBot(self.store, session=session).translate(batch)
        self.store.save_translations(batch, translations)
        self.store.record_collection()
        self.assertEqual(self.store.snapshot(NOW)['count'], 4)
        self.assertEqual(self.store.snapshot(NOW)['pending'], 0)
        self.assertEqual(len({row['id'] for row in self.store.snapshot(NOW)['data']}), 4)

if __name__ == '__main__':
    unittest.main()
