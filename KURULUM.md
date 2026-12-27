# Kurye: kurulum

Tek uygulama, tek adres. Kim hangi hesapla girerse ona göre ekran açılır:
- **Dükkan hesabı:** Tablet ekranı açılır. Siparişler, gruplama, harita, ekip yönetimi ve ayarlar burada.
- **Şoför hesabı:** Telefon ekranı açılır. Şoför sadece kendi rotasını görür.

## Önce denemek istersen (kurulum yok)
`index.html`'i aç ya da klasörü Netlify'a koy (aşağıda 3. adım). `ayarlar.js` boşsa uygulama **demo modunda** açılır.
Giriş ekranında **"Örnek restoranı kur"**'a bas. The Central ve 3 şoför hazır gelir, hepsinin şifresi `123456`.
Demo modunda veriler sadece o tarayıcıda kalır. Bir sekmede dükkanı, diğer sekmelerde şoförleri açıp deneyebilirsin.

## 1) Firebase projesi (ücretsiz, kredi kartı gerekmez)
1. https://console.firebase.google.com adresinde **Proje ekle**'ye bas. Ad olarak örneğin `kurye` yaz. Analytics'i kapatabilirsin.
2. **Build › Authentication › Get started**'a gir. **Sign-in method** sekmesinde **Email/Password**'ü aç (ilk anahtar yeterli) ve kaydet.
3. **Build › Realtime Database › Create database**'e gir:
   - Konum: **Belgium (europe-west1)**
   - **Start in locked mode**
4. Realtime Database sayfasında **Rules** sekmesine geç. İçindekini sil, bu klasördeki `database.rules.json` dosyasının **tamamını** yapıştır ve **Publish**'e bas.
   Bu kurallar şunu sağlar:
   - Şoför yalnızca kendi siparişlerini görür ve sadece teslim bilgisini değiştirebilir.
   - Kapatılan hesap hiçbir şey göremez.
   - Başka bir restoran senin verine erişemez.

## 2) Bağlantı bilgilerini uygulamaya koy
1. Sol üstteki dişliye bas, **Project settings**'e gir. **Your apps** bölümünde web simgesine (`</>`) bas. Ad olarak `kurye` yaz.
2. Çıkan `firebaseConfig` bilgilerini `js/ayarlar.js` dosyasına yapıştır:
   ```js
   const FIREBASE_CONFIG = {
     apiKey: "AIza...",
     authDomain: "kurye-xxxx.firebaseapp.com",
     databaseURL: "https://kurye-xxxx-default-rtdb.europe-west1.firebasedatabase.app",
     projectId: "kurye-xxxx",
   };
   ```
   `databaseURL` satırı şart. Bu adresi Realtime Database sayfasının üstünde görebilirsin. Bu bilgiler gizli değildir, güvenliği 1. adımdaki kurallar sağlar.

## 3) İnternete koy
1. https://app.netlify.com/drop adresine git ve `kurye` klasörünü sürükle. Sana `https://....netlify.app` gibi bir adres verir.
2. **Önemli:** Firebase'de **Authentication › Settings › Authorized domains** bölümüne bu netlify adresini ekle. Eklemezsen giriş çalışmaz.
3. Kodu değiştirdiğinde klasörü aynı sitenin **Deploys** bölümüne tekrar sürükle.

## 4) İlk kullanım
1. Adresi tablette aç ve **Yeni restoran kur**'a bas. Restoran adını ve adresini, kendi adını, e-postanı ve şifreni gir. Bu, abinin dükkan hesabı olur.
2. Tablette **Ekip › Yönet**'e gir. Her şoför için ad, e-posta ve renk seç, **Hesabı aç**'a bas.
   Çıkan giriş bilgilerini şoföre ver, **Kopyala** butonu var. Şoför ilk girişten sonra menüden şifresini değiştirebilir.
3. **Ana ekrana ekleme:**
   - Şoför iPhone'unda adresi Safari'de açıp **Paylaş › Ana Ekrana Ekle**'ye bassın.
   - Tablette Chrome menüsünden **Ana ekrana ekle**'yi seç.
   Uygulama sarı ikonla, tam ekran açılır.
4. **Şoför ayrılırsa:** Ekip › Yönet'te **Kapat**'a bas. Şoför anında hiçbir şey göremez olur. Yoldaki teslim edilmemiş siparişleri tekrar bekleyen listesine döner. İstediğin zaman **Aç** ile geri açabilirsin.

## Günlük kullanım (dükkan tableti)
1. **Sipariş gelince:**
   - **📷** ile fişin fotoğrafını çek. Adres, ödeme, tutar, telefon ve not otomatik okunur. Sarı alanları kontrol et, **Ekle**'ye bas.
   - Elle girmek için **＋**'ya bas.
   - Fotoğraf hiçbir yere gönderilmez, yazı tanıma tabletin içinde yapılır. İlk seferde yaklaşık 4 MB'lık dil dosyası indirilir.
2. **Şoför gelince:** Yola çıkacak siparişlere dokun (haritadaki işaretlere de dokunabilirsin).
   - Sistem en iyi teslim sırasını bulur ve rotayı haritada çizer.
   - Seçilmeyen siparişlerde **"+3 dk"** gibi bir ipucu çıkar: o siparişi de eklersen son teslim ne kadar uzar.
   - **✨ Öner**: En uzun bekleyen siparişin çevresinden mantıklı bir paket seçer.
3. Şoförü seç ve **Gönder**'e bas. Rota aynı sırayla şoförün telefonuna düşer.

## Ayarlar (dükkan › menü › Ayarlar)
- **Bir şoföre en fazla kaç sipariş:** Varsayılan 5.
- **Fazladan şoför eşiği:** Varsayılan 6 dakika. Bir şoför daha göndermek müşterilere toplamda en az bu kadar zaman kazandırmıyorsa, siparişler daha az şoföre toplanır.
- **Teslim hedefi:** Varsayılan 45 dakika. Bu süreyi aşacak siparişler öne alınır ve kırmızı görünür.

## Bilinen sınırlar
- **iPhone'da konum:** Şoför uygulaması açık ve ekran açıkken konum canlı gider. Başka uygulamaya geçince durur. Geri dönünce ve butonlara basınca tekrar gönderilir.
- **Yol servisi:** Yol süreleri şimdilik ücretsiz OSRM deneme sunucusundan geliyor. Gerçek kullanımda OpenRouteService (ücretsiz anahtarla) ya da kendi sunucumuz kullanılmalı.
- **Hesap silme:** Firebase ücretsiz pakette hesaplar uygulamadan silinemez, sadece kapatılır. Tamamen silmek için Firebase konsolunda Authentication › Users bölümünü kullan.

## Geliştirici notu
- Güvenlik kuralları `araclar/kurallar.js` dosyasından üretilir: `node araclar/kurallar.js > database.rules.json`
- Veri yapısı `js/veri.js` dosyasının başında anlatılıyor.
