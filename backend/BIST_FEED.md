# BIST haber saatleri

BIST kutusu sunucunun haberi ilk yakaladığı zamana göre sıralanır. `receivedAt` bu anın milisaniye zaman damgası; `time` ve `zaman` Türkiye saatindeki karşılığıdır. Aynı haber yeniden çekilince veya yayın saati güncellenince geliş saati değişmez. Yeni kaynakta aynı başlığın tekrarı da haberin yeniden yukarı çıkmasına neden olmaz.

Kaynak yayın zamanı `timestamp` ve `publishedAt` alanlarında korunur. `publishedTime` detayda gösterilir. Günlük filtre, geliş zamanı yerine kaynak yayın tarihini kontrol eder: dün yayımlanıp bugün RSS'e giren haber kutuya alınmaz. Günlük Türkiye saati 00.00 temizliği devam eder.

İlk taramada aynı anda keşfedilen haberlerin geliş saati aynıdır; eşitlikler kaynak yayın saatiyle sıralanır. Saat, kullanıcının tarayıcıyı açtığı anı değil backend'in ilk tespitini belirtir.

Geliş saatleri `backend/.data/bist-arrivals.sqlite3` dosyasında saklanır. `BIST_NEWS_DB_PATH` ile farklı bir dosya seçilebilir. `GLOBAL_NEWS_DB_PATH` bir kalıcı diske ayarlıysa BIST dosyası da varsayılan olarak aynı klasöre konur. Dosya korunduğu sürece yeniden başlatmalarda saatler sabit kalır; Render'ın geçici dosya sistemi silinirse ilk tespit geçmişi de sıfırlanır. Yedi günden eski saat kayıtları temizlenir.

## RSS kaynakları

BIST & Türkiye kutusu 24 yayıncının 26 RSS akışını tarar. Yeni akışlar:

| Kaynak etiketi | RSS | Kapsam |
| --- | --- | --- |
| BLOOMBERG HT | https://www.bloomberght.com/rss/tum-haberler.xml | Tüm haberler |
| EKONOMİ GAZETESİ | https://www.ekonomigazetesi.com/rss.xml | RSS akışı |
| EURONEWS | https://tr.euronews.com/rss?level=theme&name=economy | Ekonomi |
| EURONEWS | https://tr.euronews.com/rss?level=theme&name=markets | Piyasalar |
| NTV PARA | https://www.ntv.com.tr/ekonomi.rss | Mevcut ntvpara.rss akışına ek |
| DEFENCETURK | https://www.defenceturk.net/feed | RSS akışı |
| SAVUNMASANAYİST | https://www.savunmasanayist.com/feed/ | RSS akışı |
| SAVUNMATR | https://www.savunmatr.com/feed/ | RSS akışı |
| SANAYİ GAZETESİ | https://sanayigazetesi.com.tr/feed | RSS akışı |
| DÜNYA | https://www.dunya.com/rss | Yalnızca Ekonomi, Finans ve Gündem |
| DÖVİZ.COM | https://www.doviz.com/news/rss | RSS akışı |

Dünya filtresi kaynak alan adını doğrular; RSS kategori etiketi veya haber URL'sindeki kategori bölümünü kullanır. Başlıktaki kelimeler kategori sayılmaz. Mevcut kaynaklar ve filtreleri korunur. NTV ve Euronews'in birden fazla akışında aynı haber için kaynak etiketi ve kimlik aynı kalır; başlık tekrarları tekilleştirilir.

12 Aralık 2026 canlı kontrolde yeni 11 URL'nin tamamı HTTP 200 ve ayrıştırılabilir RSS döndürdü. Sanayi Gazetesi'nin `/feed/` adresi `/feed` adresine yönlenir. NTV'nin ek ekonomi akışı o kontrolde eski tarihli haberler, Euronews markets akışı ise önceki günlere ait haberler döndürdü; bunlar günlük filtreyi aşmaz. Çalışan RSS, her gün yeni haber bulunduğu anlamına gelmez. Kaynak başına en fazla 15 uygun haber alınır.

Kategori sınırları ve örtüşen akışların tekilleştirilmesi `backend/test_bist_sources.py` ile doğrulanır.

### Ek ekonomi kaynakları

- SABAH: https://www.sabah.com.tr/rss/ekonomi.xml
- HÜRRİYET: https://www.hurriyet.com.tr/rss/ekonomi — HTTP adresi HTTPS’ye yönlenir; karma kategoriler nedeniyle ekonomi filtresi ve alan adı doğrulaması uygulanır.
- CUMHURİYET: https://www.cumhuriyet.com.tr/rss/ekonomi
- TÜRKİYE GAZETESİ: https://www.turkiyegazetesi.com.tr/rss — yalnızca ekonomi; RSS kategorisi veya URL bölümüyle filtrelenir, alan adı doğrulanır.

12 Aralık 2026 kontrolünde dört kaynak da HTTP 200 ve ayrıştırılabilir RSS döndürdü. Hürriyet bu kontrolde bugüne ait uygun ekonomi haberi döndürmedi; eski kayıtlar gösterilmez. Günlük filtre ve kaynak başına 15 haber sınırı korunur. Türkiye Gazetesi ilk kaynak listesinde bulunuyordu; `70e625d` (2 Kasım 2026) değişikliğiyle Dünya ile birlikte listeden çıkarılmıştı. Bu değişiklik Türkiye Gazetesi’ni ekonomi filtresiyle geri ekler.

HABER GLOBAL: https://haberglobal.com/rss — yalnızca ekonomi; alan adı doğrulanır ve RSS kategorisi veya URL bölümüyle filtrelenir. 12 Aralık 2026 canlı kontrolde HTTP 200, 50 RSS kaydı ve bugüne ait ekonomi haberleri doğrulandı. Diğer kategoriler ve önceki günün haberleri alınmaz.
