// Kurye — fiş fotoğrafından sipariş okuma (OCR)
// Fotoğraf hiçbir sunucuya gönderilmez: yazı tanıma (Tesseract) tabletin kendi tarayıcısında çalışır.
// İlk kullanımda ~4 MB'lık Hollandaca dil dosyası indirilir, sonra tarayıcıda saklanır.
//
//   const r = await FisOku.oku(dosya, yuzde => …)   →  { metin, adres, odeme, tutar, tel, not, no }
//   FisOku.ayikla(metin)                             →  sadece metinden ayıklama (test için)

const TESSERACT = {
  betik: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
  corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",
  langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/nld/4.0.0_best_int",
};

// Teslimat bölgesindeki ve çevresindeki belediyeler (yanlış okunan şehir adlarını düzeltmek için)
const BOLGE_SEHIRLER = ["Vorselaar", "Pulle", "Grobbendonk", "Bouwel", "Lille", "Pulderbos", "Zandhoven", "Herentals", "Nijlen", "Viersel",
  "Massenhoven", "Wechelderzande", "Poederlee", "Gierle", "Tielen", "Lichtaart", "Kessel", "Bevel", "Emblem", "Oelegem", "Ranst", "Halle", "Westmeerbeek"];

// Ödeme durumunu gösteren kelimeler (biri metinde yoksa ödeme satırı ayrıca okunur)
const ODEME_VAR = /(betaald|betaal d|contant|cash|kontant|bancontact|online|payconiq|voldaan)/i;

// Okuma ayarları: 3 fişte (2 gerçek Bestelmandje fişi, biri nakit + 1 örnek) onlarca ayar denendi;
// bu ayar 19/19 alanı doğru okudu (ortalama ~1,1 sn). mod "duz" = gölge düzleştirilmiş gri (ince rakamlar korunur),
// psm 6 = satırları baştan sona oku, pay 0 = kağıdın kenarından kes.
const FIS_AYAR = { genislik: 1400, esik: 0.2, psm: "6", pay: 0, mod: "duz" };

const FisOku = (() => {
  let kutuphaneSoz = null, isciSoz = null, ilerlemeCb = null;

  function kutuphane() {
    if (window.Tesseract) return Promise.resolve();
    if (!kutuphaneSoz) kutuphaneSoz = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = TESSERACT.betik;
      s.onload = res; s.onerror = () => { kutuphaneSoz = null; rej(new Error(t("ocrYuklenemedi"))); };
      document.head.appendChild(s);
    });
    return kutuphaneSoz;
  }
  async function isci() {
    await kutuphane();
    if (!isciSoz) isciSoz = (async () => {
      const w = await Tesseract.createWorker("nld", 1, {
        workerPath: TESSERACT.workerPath, corePath: TESSERACT.corePath, langPath: TESSERACT.langPath,
        logger: m => { if (ilerlemeCb && m.status === "recognizing text") ilerlemeCb(m.progress); },
      });
      // Fiş = tek sütun, satır satır metin (PSM 4); kelime arası boşlukları koru
      await w.setParameters({ tessedit_pageseg_mode: FIS_AYAR.psm, preserve_interword_spaces: "1" });
      return w;
    })().catch(e => { isciSoz = null; throw e; });
    return isciSoz;
  }
  // Dükkan ekranı açılınca arka planda hazırla: fotoğraf çekildiğinde indirme/başlatma beklenmesin
  function isit() { if (!isciSoz) isci().catch(() => {}); }

  const griTon = (d, i) => (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
  function otsu(hist, n) {
    let top = 0; for (let i = 0; i < 256; i++) top += i * hist[i];
    let sB = 0, wB = 0, en = 0, esik = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (top - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > en) { en = v; esik = i; }
    }
    return esik;
  }
  // Fotoğraftaki fişi bul: kağıt, arka plandan (masa, kumaş) belirgin açık renkli büyük bölgedir
  function fisiBul(img) {
    const k = 400 / Math.max(img.naturalWidth, img.naturalHeight), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { g[j] = griTon(d, i); hist[g[j]]++; }
    const esik = otsu(hist, w * h);
    const enUzunAralik = (dizi, sinir) => { let en = [0, -1], bas = -1; for (let i = 0; i <= dizi.length; i++) { if (i < dizi.length && dizi[i] > sinir) { if (bas < 0) bas = i; } else if (bas >= 0) { if (i - 1 - bas > en[1] - en[0]) en = [bas, i - 1]; bas = -1; } } return en; };
    const sutun = new Float32Array(w); for (let xx = 0; xx < w; xx++) { let n = 0; for (let yy = 0; yy < h; yy++) if (g[yy * w + xx] > esik) n++; sutun[xx] = n / h; }
    const [x0, x1] = enUzunAralik(sutun, 0.3);
    const satir = new Float32Array(h); for (let yy = 0; yy < h; yy++) { let n = 0; for (let xx = x0; xx <= x1; xx++) if (g[yy * w + xx] > esik) n++; satir[yy] = n / Math.max(1, x1 - x0 + 1); }
    const [y0, y1] = enUzunAralik(satir, 0.4);
    const alan = (x1 - x0 + 1) * (y1 - y0 + 1) / (w * h);
    if (x1 <= x0 || y1 <= y0 || alan < 0.08 || alan > 0.97) return null; // emin değilsek kesme
    // negatif pay = kağıdın kenarından biraz içeriden kes (kenar çizgisi okunup satırlara karışmasın)
    const pay = FIS_AYAR.pay * Math.max(w, h);
    return { x: Math.max(0, (x0 - pay) / k), y: Math.max(0, (y0 - pay) / k), w: Math.min(img.naturalWidth, (x1 - x0 + 2 * pay) / k), h: Math.min(img.naturalHeight, (y1 - y0 + 2 * pay) / k) };
  }

  // Fotoğrafı okumaya hazırla: fişi kes, okunaklı boyuta getir, gölgeyi yerel eşikle temizle (siyah-beyaz)
  async function hazirla(dosya) {
    const url = URL.createObjectURL(dosya);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(t("fisOkunamadi"))); i.src = url; });
      const kes = fisiBul(img) || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
      // Fişin genişliği ~1100 px olsun: harfler yeterince büyük, okuma hızlı
      const k = Math.min(2, Math.max(0.35, FIS_AYAR.genislik / kes.w));
      const w = Math.round(kes.w * k), h = Math.round(kes.h * k);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.imageSmoothingQuality = "high"; x.drawImage(img, kes.x, kes.y, kes.w, kes.h, 0, 0, w, h);
      const v = x.getImageData(0, 0, w, h), d = v.data, n = w * h, g = new Float32Array(n);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = griTon(d, i);
      // Bradley yerel eşik: her pikseli çevresinin ortalamasıyla karşılaştır (gölge ve kırışıklık etkisini siler)
      const ii = new Float64Array((w + 1) * (h + 1));
      for (let yy = 0; yy < h; yy++) { let sat = 0; for (let xx = 0; xx < w; xx++) { sat += g[yy * w + xx]; ii[(yy + 1) * (w + 1) + xx + 1] = ii[yy * (w + 1) + xx + 1] + sat; } }
      const r = Math.max(8, Math.round(w / 24)), T = FIS_AYAR.esik, m = new Uint8Array(n); // m: mürekkep maskesi
      for (let yy = 0; yy < h; yy++) {
        const ya = Math.max(0, yy - r), yb = Math.min(h - 1, yy + r);
        for (let xx = 0; xx < w; xx++) {
          const xa = Math.max(0, xx - r), xb = Math.min(w - 1, xx + r), say = (xb - xa + 1) * (yb - ya + 1);
          const top = ii[(yb + 1) * (w + 1) + xb + 1] - ii[ya * (w + 1) + xb + 1] - ii[(yb + 1) * (w + 1) + xa] + ii[ya * (w + 1) + xa];
          const j = yy * w + xx, i = j * 4, oran = g[j] * say / Math.max(1, top);
          m[j] = oran < 1 - T ? 1 : 0;
          // "esik": saf siyah-beyaz · "duz": gölge düzleştirilmiş gri (ince rakam çizgileri korunur)
          const deger = FIS_AYAR.mod === "esik" ? (m[j] ? 0 : 255) : Math.max(0, Math.min(255, 255 * (oran - 0.35) / 0.6));
          d[i] = d[i + 1] = d[i + 2] = deger;
        }
      }
      // Kenara değen siyah lekeleri sil (el, masa, araba içi): fişteki yazı kenara değmez
      const yigin = [];
      const ekle = j => { if (m[j]) { m[j] = 0; d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = 255; yigin.push(j); } };
      for (let xx = 0; xx < w; xx++) { ekle(xx); ekle((h - 1) * w + xx); }
      for (let yy = 0; yy < h; yy++) { ekle(yy * w); ekle(yy * w + w - 1); }
      while (yigin.length) {
        const j = yigin.pop(), xx = j % w, yy = (j / w) | 0;
        if (xx > 0) ekle(j - 1); if (xx < w - 1) ekle(j + 1); if (yy > 0) ekle(j - w); if (yy < h - 1) ekle(j + w);
      }
      x.putImageData(v, 0, 0);
      // Eğikliği ölç ve düzelt: siyah piksellerin satır dağılımı en "keskin" olduğu açı (−8°…+8°)
      const ornek = []; const adim = Math.max(1, Math.floor(Math.sqrt(n / 40000)));
      for (let yy = 0; yy < h; yy += adim) for (let xx = 0; xx < w; xx += adim) if (m[yy * w + xx]) ornek.push(xx, yy);
      let enAci = 0, enPuan = -1;
      for (let a = -8; a <= 8.001; a += 0.4) {
        const r_ = a * Math.PI / 180, sn = Math.sin(r_), cs = Math.cos(r_), kova = new Float64Array(h + w);
        for (let i = 0; i < ornek.length; i += 2) kova[Math.round(ornek[i + 1] * cs - ornek[i] * sn + w)]++;
        let puan = 0; for (let i = 0; i < kova.length; i++) puan += kova[i] * kova[i];
        if (puan > enPuan) { enPuan = puan; enAci = a; }
      }
      let cikti = c;
      if (Math.abs(enAci) >= 0.6) {
        cikti = document.createElement("canvas"); cikti.width = w; cikti.height = h;
        const cx = cikti.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h);
        cx.translate(w / 2, h / 2); cx.rotate(-enAci * Math.PI / 180); cx.drawImage(c, -w / 2, -h / 2);
      }
      const kucuk = document.createElement("canvas"), kk = 160 / Math.max(kes.w, kes.h); kucuk.width = Math.round(kes.w * kk); kucuk.height = Math.round(kes.h * kk);
      kucuk.getContext("2d").drawImage(img, kes.x, kes.y, kes.w, kes.h, 0, 0, kucuk.width, kucuk.height);
      return { tuval: cikti, onizleme: kucuk.toDataURL("image/jpeg", 0.7), aci: enAci };
    } finally { URL.revokeObjectURL(url); }
  }

  async function oku(dosya, ilerleme) {
    ilerlemeCb = ilerleme || null;
    const bas = performance.now();
    const [{ tuval, onizleme }, w] = await Promise.all([hazirla(dosya), isci()]);
    if (w.__psm !== FIS_AYAR.psm) { await w.setParameters({ tessedit_pageseg_mode: FIS_AYAR.psm }); w.__psm = FIS_AYAR.psm; }
    const { data } = await w.recognize(tuval, {}, { text: true, blocks: true });
    let metin = data.text || "";
    // Ödeme durumu kritik: ana okumada çıkmadıysa ("NIET BETAALD" gibi büyük yazılar atlanabiliyor),
    // tarih satırları ile ilk ürün arasındaki bandı tek başına bir kez daha oku (küçük alan, hızlı)
    if (!ODEME_VAR.test(metin)) {
      const satirlar = (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
      // Üst sınır: fişin üst yarısındaki sipariş no / LEVERING / tarih satırları ("bestelmandje.be" alttadır, hariç)
      const ust = satirlar.filter(l => l.bbox.y1 < tuval.height * 0.5 && !/bestelmandje/i.test(l.text) && /(bestel|bevest|levering|\d{2}\/\d{2}\/\d{2,4})/i.test(l.text)).map(l => l.bbox.y1);
      const altSatir = satirlar.find(l => ust.length && l.bbox.y0 > Math.max(...ust) && /(^\s*[1-9lI]\s?x\b|€|\d+[.,]\d{2})/i.test(l.text));
      if (ust.length) {
        const y0 = Math.max(...ust) + 2, y1 = altSatir ? altSatir.bbox.y0 - 2 : Math.min(tuval.height, y0 + tuval.height * 0.15);
        if (y1 - y0 > 20) {
          const bant = document.createElement("canvas"); bant.width = tuval.width; bant.height = y1 - y0;
          bant.getContext("2d").drawImage(tuval, 0, y0, tuval.width, y1 - y0, 0, 0, tuval.width, y1 - y0);
          await w.setParameters({ tessedit_pageseg_mode: "11" }); // seyrek metin: büyük tek satırları kaçırmaz
          const ek = (await w.recognize(bant)).data.text || "";
          await w.setParameters({ tessedit_pageseg_mode: FIS_AYAR.psm });
          metin += "\n" + ek;
        }
      }
    }
    // Kritik satırlar (telefon, sipariş no): satırı büyütüp "sadece rakam" modunda bir kez daha oku.
    // Rakam beklenince 1/l, #/4, 0/O karışmaz; satır küçük olduğu için hızlıdır.
    const tumSatirlar = (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
    const rakamOku = async satir => {
      // Sadece rakam içeren kelimelerin bölgesi ("GSM 0470…" → "0470…" kısmı)
      const kel = (satir.words || []).filter(k => /[\d+#]/.test(k.text));
      const bb = kel.length ? { x0: Math.min(...kel.map(k => k.bbox.x0)), y0: Math.min(...kel.map(k => k.bbox.y0)), x1: Math.max(...kel.map(k => k.bbox.x1)), y1: Math.max(...kel.map(k => k.bbox.y1)) } : satir.bbox;
      const pad = 8, x0 = Math.max(0, bb.x0 - pad), y0 = Math.max(0, bb.y0 - pad);
      const gw = Math.min(tuval.width, bb.x1 + pad) - x0, gh = Math.min(tuval.height, bb.y1 + pad) - y0;
      if (gw < 10 || gh < 8) return "";
      const c2 = document.createElement("canvas"); c2.width = gw * 2; c2.height = gh * 2;
      const x2 = c2.getContext("2d"); x2.imageSmoothingQuality = "high"; x2.drawImage(tuval, x0, y0, gw, gh, 0, 0, gw * 2, gh * 2);
      return ((await w.recognize(c2)).data.text || "").trim();
    };
    const ek = {};
    const telSatir = tumSatirlar.find(l => { const r = (l.text.match(/\d/g) || []).length; return r >= 9 && r <= 13 && !/[€\/:]|\d[.,]\d{2}\b/.test(l.text) && !/bestel/i.test(l.text); });
    const noSatir = tumSatirlar.find(l => /bestel|order/i.test(l.text) && /\d{4,}/.test(l.text));
    if (telSatir || noSatir) {
      await w.setParameters({ tessedit_pageseg_mode: "7", tessedit_char_whitelist: "+#0123456789 " });
      try {
        if (telSatir) { const t_ = (await rakamOku(telSatir)).replace(/\s+/g, ""); if (telefonGecerli(t_)) ek.tel = t_; }
        if (noSatir) { const t_ = (await rakamOku(noSatir)).match(/#\s*(\d{4,12})/); if (t_) ek.no = t_[1]; }
      } finally { await w.setParameters({ tessedit_pageseg_mode: FIS_AYAR.psm, tessedit_char_whitelist: "" }); }
    }
    ilerlemeCb = null;
    const sonuc = ayikla(metin);
    // "NIET BETAALD" dev harflerle basılır: "NIET" okunamasa bile ödeme satırı diğer satırlardan
    // belirgin büyükse nakit say (nakit siparişi "ödendi" sanmak, paranın alınmamasına yol açar)
    const yukseklik = tumSatirlar.map(l => l.bbox.y1 - l.bbox.y0).filter(x => x > 4).sort((a, b) => a - b);
    const orta = yukseklik.length ? yukseklik[Math.floor(yukseklik.length / 2)] : 0;
    const odemeSatir = tumSatirlar.find(l => /beta+l|betaa/i.test(l.text));
    if (odemeSatir && orta && (odemeSatir.bbox.y1 - odemeSatir.bbox.y0) >= orta * 1.5) sonuc.odeme = "nakit";
    if (ek.tel) sonuc.tel = ek.tel;
    if (ek.no) sonuc.no = ek.no;
    sonuc.telSupheli = !!sonuc.tel && !telefonGecerli(sonuc.tel);
    return { metin, onizleme, sureMs: Math.round(performance.now() - bas), ...sonuc };
  }

  // Belçika numarası mı? Cep: (+32|0)4xx xx xx xx · Sabit: (+32|0) + 8 rakam
  function telefonGecerli(t_) {
    const r = String(t_ || "").replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^0032/, "32");
    return /^(32|0)4\d{8}$/.test(r) || /^(32|0)[1-9]\d{7}$/.test(r);
  }

  // ---------- Metinden bilgi ayıklama ----------
  const SOKAK_EKI = "straat|str|laan|weg|baan|dreef|plein|lei|markt|hof|dijk|pad|veld|velden|berg|bos|ring|singel|kaai|vest|steeg|park|kouter|akker|heide|gaarde|wijk|hoek|dries|beemd|loop|hei|donk|rij|kant";
  const SOKAK = new RegExp(`([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.\\- ]{1,40}?(?:${SOKAK_EKI}))\\b[ ,.:]*(\\d{1,4}\\s?[A-Za-z]?(?:\\s?(?:bus|b|/)\\s?\\d{1,3})?)\\b`, "i");
  const POSTA = /\b([1-9OIlSB][0-9OoIlSB]{3})\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ015'\- ]{1,30})/;
  const ETIKET_ADRES = /(lever|bezorg|aflever|klant|adres|address|delivery)/i;
  const rakam = s => s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
  function mesafe(a, b) { // Levenshtein
    a = a.toLowerCase(); b = b.toLowerCase();
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function sehirDuzelt(s) {
    // OCR karışıklıkları: 1→l, 0→o, 5→s (Vorse1aar → Vorselaar)
    const temiz = s.trim().split(/\s+/)[0].replace(/1/g, "l").replace(/0/g, "o").replace(/5/g, "s").replace(/[^A-Za-zÀ-ÿ'\-]/g, "");
    let en = null, ep = 99;
    BOLGE_SEHIRLER.forEach(x => { const m = mesafe(temiz, x); if (m < ep) { ep = m; en = x; } });
    return ep <= Math.max(1, Math.floor(temiz.length / 4)) ? { ad: en, bolgede: true } : { ad: temiz.charAt(0).toUpperCase() + temiz.slice(1).toLowerCase(), bolgede: false };
  }
  // Dükkanın kendi adresi fişin başında yazar: onu müşteri adresi sanma
  function dukkanAdresiMi(sokak, no) {
    const d = String(DUKKAN.adres || "").toLowerCase(), sonKelime = sokak.toLowerCase().split(/[\s\-]+/).pop();
    const n = String(no).match(/\d+/);
    return !!d && !!sonKelime && d.includes(sonKelime) && !!n && new RegExp("\\b" + n[0] + "\\b").test(d);
  }

  function ayikla(metin) {
    // Satır başındaki/sonundaki çöp parçaları at (arka plan dokusundan gelen "DO", "EE |", "&" gibi)
    const copAt = l => { const k = l.split(" "); while (k.length > 1 && /^([A-Z]{1,3}|[^A-Za-zÀ-ÿ0-9#€+]+|[A-Za-z]{1,2}[|!\]])$/.test(k[0]) && !/^(\d|#)/.test(k[1] || "")) k.shift(); while (k.length > 1 && /^([A-Z]{1,3}|[^A-Za-zÀ-ÿ0-9€]+)$/.test(k[k.length - 1])) k.pop(); return k.join(" "); };
    const satirlar = String(metin).split(/\r?\n/).map(l => copAt(l.replace(/[|_~=*•·]+/g, " ").replace(/\s+/g, " ").trim())).filter(Boolean);
    const tum = satirlar.join("\n");
    // Adres: posta kodu + şehir satırı, ve onun üstündeki (ya da aynı satırdaki) sokak + numara
    const adaylar = [];
    satirlar.forEach((l, i) => {
      const p = l.match(POSTA); if (!p) return;
      const kod = rakam(p[1]); if (!/^[1-9]\d{3}$/.test(kod)) return;
      const sehir = sehirDuzelt(p[2]);
      let sok = null;
      for (const j of [i, i - 1, i - 2]) {
        if (j < 0) continue;
        const parca = j === i ? l.slice(0, p.index) : satirlar[j];
        const m = parca.match(SOKAK);
        if (m) {
          // "THE CENTRAL - Kerkstraat" / "Adres: Heirbaan" → sadece sokak adı
          const ad_ = m[1].split(/\s[-–]\s|:\s*/).pop().replace(/^(adres|address|leveradres|bezorgadres|afleveradres|klant)\s*/i, "").trim();
          sok = { ad: ad_, no: m[2].replace(/\s*(?:bus|b|\/)\s*(\d+)/i, " bus $1").replace(/\s+/g, " ").trim() }; break;
        }
        const yedek = parca.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.\- ]{2,40}?)\s+(\d{1,4}[A-Za-z]?)$/);
        if (yedek && !/(tel|gsm|totaal|btw|nr|order|bestel)/i.test(yedek[1])) { sok = { ad: yedek[1].trim(), no: yedek[2] }; break; }
      }
      if (sok) { const k = sok.ad.split(" "); while (k.length > 1 && /^[A-Z]{1,3}$/.test(k[0])) k.shift(); sok.ad = k.join(" "); }
      if (!sok || dukkanAdresiMi(sok.ad, sok.no)) return;
      let puan = (sehir.bolgede ? 3 : 0) + (satirlar.slice(Math.max(0, i - 4), i + 1).some(x => ETIKET_ADRES.test(x)) ? 2 : 0) + i / 1000;
      // TAMAMI BÜYÜK HARFSE düzgün yaz (SCHOOLSTRAAT → Schoolstraat)
      const sokAd = sok.ad === sok.ad.toUpperCase() ? sok.ad.toLowerCase().replace(/(^|[\s\-])\S/g, c => c.toUpperCase()) : sok.ad;
      adaylar.push({ adres: `${sokAd} ${sok.no}, ${kod} ${sehir.ad}`, puan, satir: i });
    });
    adaylar.sort((a, b) => b.puan - a.puan);

    // Ödeme
    let odeme = null;
    if (/\b(contant|cash|kontant|bij levering|aan de deur|niet betaald|onbetaald|nog te betalen)\b/i.test(tum)) odeme = "nakit";
    else if (/(betaald|online|bancontact|payconiq|ideal|mollie|paypal|visa|mastercard|voldaan|paid)/i.test(tum)) odeme = "odendi";
    // Toplam: "Totaal" (yanlış okunsa da: Tota, Totaa…); bulunamazsa fişteki en büyük tutar
    let tut = tum.match(/(tota\w*|total|te betalen|bedrag)[^\d\n]{0,40}(\d{1,3}[.,]\d{2})/i);
    if (!tut) { const hepsi = [...tum.matchAll(/€\s?(\d{1,3}[.,]\d{2})/g)].map(m => m[1]); if (hepsi.length) tut = [0, 0, hepsi.sort((a, b) => parseFloat(b.replace(",", ".")) - parseFloat(a.replace(",", ".")))[0]]; }
    // Telefon: fişin başındaki dükkan numarasını alma → sipariş numarası satırından sonrasına bak
    const basI = satirlar.findIndex(l => /bestel|order|bon\b/i.test(l));
    const altMetin = satirlar.slice(Math.max(0, basI + 1)).join("\n");
    const tel = altMetin.match(/(\+32|0032|\b32|\b0)\s?4\d{2}[\s./-]?\d{2}[\s./-]?\d{2}[\s./-]?\d{2}\b/) || altMetin.match(/(\+32|\b0)\s?\d{1,2}[\s./-]?\d{2,3}[\s./-]?\d{2}[\s./-]?\d{2}\b/);
    // Müşteri adı: adres bloğundan sonraki 1-3 satırda, rakamsız 2-4 kelimelik isim (zildeki adı bulmak için)
    let musteri = null;
    if (adaylar.length) {
      for (const l of satirlar.slice(adaylar[0].satir + 1, adaylar[0].satir + 4)) {
        if (/^[A-ZÀ-Ý][a-zà-ÿ'\-]+( [A-ZÀ-Ýa-z][a-zà-ÿ'\-]+){1,3}$/.test(l) && !/(btw|kasticket|bedankt|smakelijk|tel|gsm|betaa?ld|contant|cash|levering|online|totaal|opmerking|bestel|friet|look)/i.test(l)) { musteri = l; break; }
      }
    }
    const noM = tum.match(/(bestelling|bestelnummer|bestelnr|order|bon)\s*(nr|nummer)?\.?\s*[:]?\s*(#?)\s*(\d{3,12})/i);
    // Bestelmandje numaranın önüne hep "#" koyar; okuma "#"i "4" sanarsa (#2529… → 42529…) baştaki 4'ü at
    let siparisNo = noM ? noM[4] : null;
    if (noM && !noM[3] && /^4\d{8,}$/.test(siparisNo)) siparisNo = siparisNo.slice(1);
    // Teslimat notu: sadece toplamdan SONRAKİ "Opmerking". Üstteki opmerking'ler ürün notudur
    // ("Opmerking: Zonder artisjok" → mutfak için, şoför için değil).
    let not = null;
    const topI = satirlar.findIndex(l => /^(tota\w*|total|te betalen)\b/i.test(l));
    satirlar.forEach((l, i) => {
      if (topI >= 0 && i <= topI) return;
      const m = l.match(/^(opmerking(en)?|notitie|note|let op|instructie(s)?)\s*[:\-]?\s*(.*)$/i);
      if (m && !not) not = (m[4] || satirlar[i + 1] || "").trim() || null;
    });
    return {
      adres: adaylar.length ? adaylar[0].adres : null,
      adresAdaylari: adaylar.slice(0, 3).map(a => a.adres),
      odeme, tutar: tut ? tut[2].replace(".", ",") : null,
      tel: tel ? tel[0].replace(/\s+/g, " ").trim() : null,
      not, no: siparisNo, musteri,
    };
  }

  return { oku, ayikla, isit, telefonGecerli, hazirMi: () => !!isciSoz, _hazirla: hazirla }; // _hazirla: sadece test/teşhis için
})();
