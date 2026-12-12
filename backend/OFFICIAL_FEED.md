# Resmî kurumlar — Nitter RSS

`official_news_bot.py` 16 resmî hesabın ve ayrı BPT Finans hesabının `/{account}/rss` adresini tarama turu tamamlandıktan 60 saniye sonra
yeniden kontrol eder. `GET /api/official-news` bugünün (Europe/Istanbul) kendi
paylaşımlarını, hesap bazlı durum ve hata bilgisini döndürür. Retweet ve Nitter'ın
`R to` etiketlediği yanıtlar alınmaz. Metinler çevrilmez, HTML çalıştırılmaz;
kaynak bağlantısı asıl X paylaşımına gider. Görsel/video indirilmez.

Varsayılan sıra (12 Aralık 2026 listesi):

1. `https://xcopy.uk`
2. `https://nitter.netbub.com`
3. `https://shitter.privacy2026.st`
4. `https://nitter.ip6arpa.uk`
5. `https://nitter.tiekoetter.com`

HTTP/bağlantı hatası veya geçersiz RSS yanıtında sıradaki sunucu denenir;
ilk geçerli RSS yanıtında durulur. Render backend ortam değişkeniyle bu sıra
değiştirilebilir (en fazla beş sunucu):

```
NITTER_INSTANCES=https://xcopy.uk,https://nitter.netbub.com,https://shitter.privacy2026.st,https://nitter.ip6arpa.uk,https://nitter.tiekoetter.com
```

12 Aralık kontrolünde xcopy.uk, hem `bptfinans` hem `memetsimsek` için gerçek RSS
döndürdü; bu nedenle ilk sıradadır. Diğer dört adres bu çalışma ortamından 403
döndürdü ve yedek olarak tutuldu. Listedeki bir instance'ın genel sağlık işareti,
RSS yolunun her ağdan açık olduğunu garanti etmez. Eski `nitter.pp.ua` ve
`shitter.thepixora.com` varsayılanlardan çıkarıldı.

Herhangi bir anahtar veya X oturum çerezi gerekmez. Boş/geçersiz ayar veri çekmez.
Render'da eski `NITTER_INSTANCES` değeri varsa varsayılanları geçersiz kılar;
yeni sırayı kullanmak için değer güncellenmeli veya kaldırılmalıdır.
Sunucu değişse de paylaşım kimliği aynı kaldığından tekrarlar birleştirilir.

Loglar: `[Resmi] @hesap: N güncel paylaşım`, HTTP hatası, bağlantı hatası veya
geçersiz RSS. HTTP 200 dönen reklam/güvenlik sayfası başarı kabul edilmez.
Geçerli ama eski/boş RSS sıfır güncel kayıt sayılır. Bu durum sunucunun güncel
olduğunu tek başına kanıtlamaz; X profiliyle son paylaşım karşılaştırılmalıdır.

Kesintide o gün alınmış kayıtlar bellekte korunur; gece yarısı API ve arayüz
eski günü gizler. Servis yeniden başlarsa kayıtlar RSS'ten tekrar yüklenir;
RSS'in geçmiş sınırını aşan paylaşımlar için kalıcı arşiv garantisi yoktur.
Birden fazla Uvicorn worker ayrı bot çalıştırır; mevcut tek worker kullanılmalı.

## Doğrulama

```
python -m unittest discover -s backend -p test_official_news_bot.py
```

Önceki nitter.click kaynağının RSS adresi kullanıcıda 403 döndürdü.
Yeni varsayılan sunucuların canlı erişilebilirliği garanti edilmez. Deploy sonrası backend
logları ve `/api/official-news` yanıtı kontrol edilmeli. Bu değişiklik için
yalnızca backend deploy edilmelidir.

## BPT Finans

Aynı toplayıcı `bptfinans` hesabını da tarama turu tamamlandıktan 60 saniye sonra yeniden kontrol eder.
`GET /api/bpt-news` yalnızca bu hesabı döndürür; resmî hesaplar ve BPT durumları
birbirinden ayrıdır. BPT kayıtları `/api/official-news` içine karışmaz.
Metin ve orijinal X bağlantısı kullanılır; görseller, retweetler ve yanıtlar
alınmaz. Diğer akışlar gibi yalnızca Türkiye saatine göre bugünün kayıtları
gösterilir. Ön yüzde en yeni kart soldadır ve yatay kaydırılır; kart bağlantısı
modal açmadan yeni sekmede asıl tweete gider. Kaynak etiketi `[BPT FİNANS] X`.
Yeni kayıtlar mevcut isteğe bağlı haber zilini kullanır, ilk yükleme sessizdir.
Kullanıcı mizuki.st üzerindeki `/bptfinans/rss` adresinin çalıştığını doğruladı;
bu değişiklik canlı ağ yerine örnek RSS ve tarayıcı test verileriyle doğrulandı.

BPT Finans kutusu backend'i 15 saniyede bir kontrol eder. Yeni bir en güncel
paylaşım geldiğinde yatay liste en soldaki yeni karta kayar; aynı yanıt tekrar
alındığında kullanıcının kaydırma konumu korunur. Kaynak Nitter sunucusunun RSS
önbelleği, ağ süreleri ve yedek sunucu denemeleri toplam gecikmeyi etkileyebilir.

## Resmî kutusuna eklenen hesaplar

Mevcut 8 hesap korunarak toplam 16 hesap izlenir:

- `@borsaistanbul` — Borsa İstanbul
- `@TCEnerji` — Enerji ve Tabii Kaynaklar Bakanlığı
- `@aBayraktar1` — Alparslan Bayraktar
- `@omerbolatTR` — Ömer Bolat
- `@mfatihkacir` — Mehmet Fatih Kacır
- `@TCSanayi` — Sanayi ve Teknoloji Bakanlığı
- `@RekabetKurumu` — Rekabet Kurumu
- `@rekabethaber` — Rekabet Haber

Bu hesaplar aynı Nitter sırası, günlük tarih filtresi ve kendi paylaşımını alma kurallarıyla işlenir. BPT Finans ayrı kutusunda kalır.
