# Global akışın bağlantı durumu

Global ve Kripto akışları, Telegram kaynağından son toplama sonucunu API yanıtına ekler:

- `collection_state`: `starting`, `ok` veya `unavailable`.
- `collection_error`: istek içeriği veya anahtar içermeyen hata kategorisi.
- `collection_checked_at`: UTC cinsinden son toplama denemesinin zamanı.

HTTP 200 ile dönen kanal tanıtım sayfası başarılı haber toplama sayılmaz. Mesaj yapısı olmayan Telegram tanıtım sayfası `Telegram preview_unavailable` olarak kaydedilir. Toplama başarısızsa, yayımlanabilir haber yokken `status=unavailable`; önceden çevrilmiş haber varken `status=partial` döner. Kayıtlı haberler silinmez. Sonraki başarılı döngü hata durumunu temizler.

Durum kontrolü `status=unavailable` yanıtını erişilemiyor olarak gösterir. Global paneli de toplama hatasını bağlantı uyarısına yansıtır. Haber sayısının sıfır olması tek başına hata sayılmaz; kaynak erişimi ve veri güncelliği ayrı konulardır.

## Render ve kaynak erişimi

Render Free hizmeti gelen trafik olmadığında uyuyabilir. Uyanma sırasında kısa API zaman aşımı ve bağlantı uyarısı görülebilir; uygulama içindeki arka plan haber işçileri, hizmet uyurken kesintisiz çalışamaz. Gün boyu veri toplamak için uyumayan bir çalışma ortamı gerekir. Bu kod değişikliği Render planını değiştirmez ve bir zamanlayıcı oluşturmaz.

2026-12-05 kontrolünde `https://t.me/s/WalterBloomberg`, mesaj listesi yerine `https://t.me/WalterBloomberg` tanıtım sayfasına yönlendi. Kanal sayfasında Telegram'ın FAKE işareti vardı. Bu nedenle hata, boş ama sağlıklı bir haber listesi olarak değerlendirilmemelidir. Kaynak değiştirmek ayrı bir karardır; bu düzeltme başka bir kanala otomatik geçiş yapmaz.

## ApeWireNews kaynağı

Kullanıcı talebiyle Global haber kaynağı `https://t.me/s/apewirenews` olarak değiştirilmiştir. Haber kimlikleri `apewirenews/<mesaj-numarası>` biçimindedir. İstanbul gün sınırı, sayfalama, Türkçe çeviri, çeviri önbelleği ve kota beklemesi korunur. Kripto kaynağı `onecryptofeed` değişmez.

Global haberlerde `$BTC`, `$NVDA` gibi cashtag etiketleri ve `@apewirenews` gibi kullanıcı adları çevirmeden önce kaldırılır. `$4B`, `$26.7B`, yüzdeler ve fiyatlar korunur. İstemci aynı temizliği çıktı üzerinde de uygular. Global tarayıcı önbelleği kaynak değişimine özel yeni bir anahtar kullanır; eski WalterBloomberg kayıtları yeni kaynakla birleştirilmez.
