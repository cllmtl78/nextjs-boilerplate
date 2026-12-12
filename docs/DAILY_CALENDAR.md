# Günlük ekonomik etkinlik programı

Ana sayfadaki takvim `/api/calendar` üzerinden yalnızca İstanbul gününe ait etkinlik adı, ülke, tarih/saat ve önem bilgisini alır. API `mode: schedule` döndürür; `actual`, `forecast`, `previous` ve `isCompleted` alanları yayımlanmaz. Arayüzde Beklenti, Önceki, Açıklandı ve sonuç bekleniyor etiketleri bulunmaz.

Program doğrudan TradingView'in herkese açık ekonomik takviminden alınır. Eulerpool API anahtarı veya Render takvim uç noktası gerekmez. Program 30 dakika önbelleklenir ve eşzamanlı istekler birleştirilir; tarayıcı ilk yüklemede, İstanbul günü değiştiğinde ve yarım saatte bir programı yeniler. Dakikalık açıklanan-veri takibi yapılmaz.

TradingView erişilemezse Forex Factory/Fair Economy'nin herkese açık haftalık JSON programı denenir. Bu yedek USD/US, EUR/EU, CNY/CN ve JPY/JP eşleştirmelerini destekler; Türkiye etkinliklerini kapsamaz. Yedek kaynak kullanımı API metadata’sında korunur; arayüzde bunun için uyarı yazısı gösterilmez. Eski haftanın listesi yeni hafta için boş bir başarı olarak sunulmaz. Boş bir gün ile bağlantı hatası ayrı gösterilir. Eski günün önbelleği yeni güne taşınmaz.

Bilinen etkinlikler yerel sözlükle Türkçeleştirilir. Diğer adlar ücretsiz çeviri servisiyle denenir; çeviri alınamazsa etkinliğin orijinal adı korunur. Tarih/saat, yayımlanmış kaynaktan gelir; bilinmeyen saat uydurulmaz.

Önceki Eulerpool okuma/eşleştirme modülleri eski uyumluluk testleri için depoda tutulur; aktif ana sayfa takvim yolu bunları çağırmaz. Render'daki `EULERPOOL_API_KEY` bu görünüm için gerekli değildir.
