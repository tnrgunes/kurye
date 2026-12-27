// Firebase güvenlik kurallarını üretir:  node araclar/kurallar.js > database.rules.json
// (Kurallar dosyası tek satırlık metinler ister; burada okunaklı yazıp sıkıştırıyoruz.)
const tek = s => s.replace(/\s+/g, " ").trim();
const BEN = "root.child('kullanicilar/' + auth.uid)";
const DUKKAN = tek(`auth != null && ${BEN}.child('rol').val() === 'dukkan' && ${BEN}.child('restoran').val() === $rid`);
const SOFOR = tek(`auth != null && ${BEN}.child('rol').val() === 'sofor' && ${BEN}.child('restoran').val() === $rid
  && root.child('restoranlar/' + $rid + '/soforler/' + auth.uid + '/aktif').val() === true`);
const UYE = `(${DUKKAN}) || (${SOFOR})`;
const SIPARIS_BENIM = `(${SOFOR}) && root.child('restoranlar/' + $rid + '/siparisler/' + $sid + '/sofor').val() === auth.uid`;

const kurallar = {
  rules: {
    kullanicilar: {
      $uid: {
        // Herkes kendi kaydını, dükkan kendi restoranındakileri okur
        ".read": tek(`auth != null && (auth.uid === $uid || (${BEN}.child('rol').val() === 'dukkan'
          && ${BEN}.child('restoran').val() === data.child('restoran').val()))`),
        ".write": tek(`auth != null && (
          (${BEN}.child('rol').val() === 'dukkan' && $uid !== auth.uid
            && (!data.exists() || data.child('restoran').val() === ${BEN}.child('restoran').val())
            && (!newData.exists() || newData.child('restoran').val() === ${BEN}.child('restoran').val()))
          ||
          ($uid === auth.uid && !data.exists() && newData.child('rol').val() === 'dukkan'
            && !root.child('restoranlar/' + newData.child('restoran').val() + '/bilgi').exists()
            && newData.parent().parent().child('restoranlar/' + newData.child('restoran').val() + '/bilgi/olusturan').val() === auth.uid)
        )`),
        ".validate": tek(`newData.hasChildren(['restoran', 'rol']) && newData.child('restoran').isString()
          && (newData.child('rol').val() === 'dukkan' || newData.child('rol').val() === 'sofor')`),
      },
    },
    restoranlar: {
      $rid: {
        // Dükkan hesabı kendi restoranında her şeyi okur ve yazar
        ".read": DUKKAN,
        ".write": DUKKAN,
        bilgi: {
          ".read": UYE,
          // Restoran ilk kez kurulurken: kuran kişi aynı anda kendini bu restoranın dükkanı yapıyor olmalı
          ".write": tek(`auth != null && !data.exists() && newData.child('olusturan').val() === auth.uid
            && newData.parent().parent().parent().child('kullanicilar/' + auth.uid + '/restoran').val() === $rid
            && newData.parent().parent().parent().child('kullanicilar/' + auth.uid + '/rol').val() === 'dukkan'`),
          ".validate": "newData.hasChildren(['ad', 'lat', 'lng'])",
        },
        ayarlar: { ".read": UYE },
        dukkanlar: {
          // Kurulum sırasında restoranı kuran kişi kendini dükkan listesine yazabilir
          $uid: { ".write": tek(`auth != null && auth.uid === $uid && !root.child('restoranlar/' + $rid + '/bilgi').exists()
            && newData.parent().parent().child('bilgi/olusturan').val() === auth.uid`) },
        },
        soforler: {
          // Şoför sadece kendi profilini görür (diğer şoförleri değil)
          $uid: { ".read": `auth != null && auth.uid === $uid && (${SOFOR})` },
        },
        durum: {
          $uid: {
            ".read": `auth.uid === $uid && (${SOFOR})`,
            ".write": `auth.uid === $uid && (${SOFOR})`,
          },
        },
        siparisler: {
          // Şoför sadece kendine atanmış siparişleri sorgulayabilir
          ".read": tek(`(${SOFOR}) && query.orderByChild === 'sofor' && query.equalTo === auth.uid`),
          ".indexOn": ["sofor", "durum"],
          $sid: {
            // Şoför kendi siparişinde sadece teslim bilgilerini değiştirebilir
            durum: { ".write": `(${SIPARIS_BENIM}) && (newData.val() === 'teslim' || newData.val() === 'atandi')` },
            teslimTs: { ".write": SIPARIS_BENIM },
            teslimKonum: { ".write": SIPARIS_BENIM },
            teslimUzaklik: { ".write": SIPARIS_BENIM },
          },
        },
      },
    },
  },
};
console.log(JSON.stringify(kurallar, null, 2));
