// Kurye — motor: harita yardımcıları, yol süreleri, akıllı gruplama (dükkan ve şoför ikisi de kullanır)

// Restoran ayarları (dükkan "Ayarlar" ekranından değiştirir; burada varsayılanlar)
const AYAR = {
  maxSiparis: 5,        // bir şoföre en fazla kaç sipariş
  soforMaliyetDk: 6,    // fazladan bir şoför ancak müşterilere toplam bu kadar dakika kazandırırsa yola çıkar
  hedefDk: 45,          // sipariş → kapı hedefi; aşacak teslimler öne alınır
  gecAgirlik: 2,
  ortHizKms: 35,
  uzakTeslimM: 300,     // adresten bu kadar uzakta "teslim edildi" basılırsa uyar
};
const AYAR_VARSAYILAN = { ...AYAR };
// Dükkanın konumu (giriş yapınca restoran bilgisinden doldurulur)
const DUKKAN = { ad: "", adres: "", lat: 51.2019, lng: 4.7712 };
const HARITA_STIL = "https://tiles.openfreemap.org/styles/liberty";
const SOFOR_RENKLERI = ["#FB923C", "#60A5FA", "#4ADE80", "#F472B6", "#A78BFA", "#22D3EE", "#FACC15", "#F87171", "#34D399", "#FDBA74"];

// ---------- Yardımcılar ----------
const R = 6371000;
const rad = d => d * Math.PI / 180;
function mesafeM(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function yon(a, b) { // derece, 0 = kuzey
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
// Yol mesafesi kuş uçuşundan ~%35 uzun kabul edilir
const yolM = (a, b) => mesafeM(a, b) * 1.35;
const dakika = m => Math.max(1, Math.round(m / 1000 / AYAR.ortHizKms * 60));
const km = m => (m / 1000).toFixed(1).replace(".", ",") + " km";
function onceSure(ts) {
  if (!ts) return t("hic");
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 15) return t("simdi");
  if (s < 60) return t("snOnce", { n: s });
  const d = Math.round(s / 60);
  return d < 60 ? t("dkOnce", { n: d }) : t("saOnce", { n: Math.round(d / 60) });
}
const saat = ts => new Date(ts).toLocaleTimeString(DIL === "nl" ? "nl-BE" : "tr-BE", { hour: "2-digit", minute: "2-digit" });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Adresi koordinata çevir (OpenStreetMap Nominatim, ücretsiz; saniyede 1 istek kuralı)
let _sonGeo = 0;
async function adresBul(adres) {
  const bekle = Math.max(0, 1100 - (Date.now() - _sonGeo));
  if (bekle) await new Promise(r => setTimeout(r, bekle));
  _sonGeo = Date.now();
  // Önce dükkanın çevresinde (yaklaşık 15 km) ara: "Kerkstraat 5" yazınca başka şehirdeki
  // Kerkstraat'ı bulmasın. Bulamazsa bütün Belçika'da arar.
  const d = 0.15, kutu = [DUKKAN.lng - d * 1.6, DUKKAN.lat + d, DUKKAN.lng + d * 1.6, DUKKAN.lat - d].join(",");
  // "bus 2" (kapı/daire no) harita aramasını şaşırtır: aramadan çıkar, adreste kalsın
  const temel = "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=be&q=" + encodeURIComponent(adres.replace(/\s*\b(bus|b)\s*\d+\b/i, ""));
  let j = await (await fetch(temel + "&viewbox=" + kutu + "&bounded=1", { headers: { "Accept-Language": "nl" } })).json();
  if (!j.length) {
    await new Promise(r => setTimeout(r, 1100)); _sonGeo = Date.now();
    j = await (await fetch(temel, { headers: { "Accept-Language": "nl" } })).json();
  }
  if (!j.length) throw new Error(t("adresYok"));
  return { lat: +j[0].lat, lng: +j[0].lon };
}

// ---------- Gerçek yol süreleri (OpenStreetMap yol ağı, OSRM ücretsiz sunucusu) ----------
const OSRM = "https://router.project-osrm.org";
const DURAK_SN = 120; // her kapıda ~2 dk
const _anahtar = p => p.lat.toFixed(5) + "," + p.lng.toFixed(5);
const _matrisOnbellek = {}, _cizgiOnbellek = {};
async function zamanAsimli(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); return await r.json(); } finally { clearTimeout(t); }
}
// Noktalar arası sürüş süresi (saniye). Servise ulaşılamazsa kuş uçuşu tahmine döner.
async function sureMatrisi(noktalar) {
  const key = noktalar.map(_anahtar).join(";");
  if (_matrisOnbellek[key]) return _matrisOnbellek[key];
  let M = null, kaynak = "tahmin";
  try {
    const j = await zamanAsimli(OSRM + "/table/v1/driving/" + noktalar.map(p => p.lng + "," + p.lat).join(";") + "?annotations=duration", 7000);
    if (j && j.code === "Ok" && j.durations) { M = j.durations.map(r => r.map(v => v == null ? 9999 : v)); kaynak = "yol"; }
  } catch (e) {}
  if (!M) M = noktalar.map(a => noktalar.map(b => yolM(a, b) / (AYAR.ortHizKms / 3.6)));
  return (_matrisOnbellek[key] = { M, kaynak });
}
// Haritada gerçek yoldan giden çizgi
async function yolCizgisi(noktalar) {
  const key = noktalar.map(_anahtar).join(";");
  if (_cizgiOnbellek[key]) return _cizgiOnbellek[key];
  let c = null;
  try {
    const j = await zamanAsimli(OSRM + "/route/v1/driving/" + noktalar.map(p => p.lng + "," + p.lat).join(";") + "?overview=full&geometries=geojson", 7000);
    if (j && j.code === "Ok") c = j.routes[0].geometry.coordinates;
  } catch (e) {}
  return (_cizgiOnbellek[key] = c || noktalar.map(p => [p.lng, p.lat]));
}

// Bir rotada her müşterinin varış zamanı (saniye, dükkandan çıkıştan itibaren)
function varislar(sira, M) {
  let t = 0, onceki = 0;
  return sira.map(i => { t += M[onceki][i] + (onceki ? DURAK_SN : 0); onceki = i; return t; });
}
// Rota puanı: müşterilerin toplam bekleme süresi (+ son varışa küçük ağırlık).
// yas[i] = müşteri i'nin şimdiden kaç saniyedir beklediği. Hedef süreyi aşacak teslimler ekstra
// cezalanır, böylece uzun süredir bekleyen siparişler öne alınır.
function rotaPuani(sira, M, yas) {
  const v = varislar(sira, M), hedef = AYAR.hedefDk * 60;
  let p = v.length ? v[v.length - 1] * 0.3 : 0;
  v.forEach((t, j) => { p += t; if (yas) p += AYAR.gecAgirlik * Math.max(0, yas[sira[j]] + t - hedef); });
  return p;
}
function permutasyonlar(d) { if (d.length <= 1) return [d]; const s = []; d.forEach((x, i) => permutasyonlar(d.filter((_, j) => j !== i)).forEach(p => s.push([x, ...p]))); return s; }
// Grubun içindeki en iyi sıra (6 durağa kadar bütün sıralamaları dener)
function enIyiSira(idx, M, yas) {
  if (idx.length <= 6) {
    let en = null, p = Infinity;
    permutasyonlar(idx).forEach(s => { const q = rotaPuani(s, M, yas); if (q < p) { p = q; en = s; } });
    return en;
  }
  const kalan = idx.slice(), sira = []; let o = 0;
  while (kalan.length) { let b = 0; kalan.forEach((x, i) => { if (M[o][x] < M[o][kalan[b]]) b = i; }); o = kalan.splice(b, 1)[0]; sira.push(o); }
  return sira;
}

// Siparişleri boştaki şoförlere böl. Gerçek yol sürelerine göre:
// 1) yöne göre dengeli başlangıç bölünmeleri dener, 2) siparişleri gruplar arasında taşıyıp/değiştirip
// müşterilerin toplam bekleme süresini en aza indirir. Vorselaar içindeki siparişleri de mahallelere göre ayırır.
//
// Kaç grup? Dükkandaki şoför sayısına kadar her sayı denenir. Fazladan her şoför SOFOR_MALIYET_SN
// "maliyet" sayılır: 3 şoföre 2/1/2 dağıtmak, 2 şoföre 3/2 dağıtmaktan ancak müşterilere belirgin
// zaman kazandırıyorsa seçilir. Böylece gereksiz yere bütün şoförler aynı anda yola çıkmaz.
async function grupla(siparisler, soforSayisi, simdi = Date.now()) {
  if (!siparisler.length) return { gruplar: [], kaynak: "", yedek: 0 };
  const { M, kaynak } = await sureMatrisi([DUKKAN, ...siparisler]);
  const n = siparisler.length;
  const yas = [0, ...siparisler.map(s => Math.max(0, (simdi - (s.olusturma || simdi)) / 1000))];
  const kEnAz = Math.ceil(n / AYAR.maxSiparis);
  const kEnCok = Math.max(kEnAz, Math.min(Math.max(1, soforSayisi), n));
  const memo = new Map();
  const bilgi = g => { const key = g.slice().sort((a, b) => a - b).join(","); if (!memo.has(key)) { const sira = enIyiSira(g, M, yas); memo.set(key, { sira, puan: rotaPuani(sira, M, yas) }); } return memo.get(key); };
  const toplam = P => P.reduce((t, g) => t + (g.length ? bilgi(g).puan : 0), 0);
  const yonlu = siparisler.map((s, i) => ({ i: i + 1, a: yon(DUKKAN, s) })).sort((x, y) => x.a - y.a).map(v => v.i);

  function bol(k) {
    // 1) Yöne göre dengeli başlangıç: bütün döndürmeleri dene
    const temel = Math.floor(n / k), fazla = n % k;
    const boyutlar = Array.from({ length: k }, (_, i) => temel + (i < fazla ? 1 : 0));
    let P = null, en = Infinity;
    for (let bas = 0; bas < n; bas++) for (let kay = 0; kay < k; kay++) {
      const Q = []; let i = bas;
      for (let j = 0; j < k; j++) { const g = []; for (let t = 0; t < boyutlar[(j + kay) % k]; t++) g.push(yonlu[(i++) % n]); Q.push(g); }
      const c = toplam(Q); if (c < en) { en = c; P = Q; }
    }
    // 2) Yerel arama: sipariş taşı / iki siparişi değiş tokuş et
    for (let tur = 0, iyilesti = true; iyilesti && tur < 40; tur++) {
      iyilesti = false;
      for (let a = 0; a < k; a++) for (const x of P[a].slice()) for (let b = 0; b < k; b++) {
        if (a === b || P[a].length <= 1 || P[b].length >= AYAR.maxSiparis || !P[a].includes(x)) continue;
        const Q = P.map(g => g.slice()); Q[a] = Q[a].filter(y => y !== x); Q[b].push(x);
        const c = toplam(Q); if (c < en - 1) { en = c; P = Q; iyilesti = true; }
      }
      for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) for (const x of P[a].slice()) for (const y of P[b].slice()) {
        if (!P[a].includes(x) || !P[b].includes(y)) continue;
        const Q = P.map(g => g.slice()); Q[a] = Q[a].map(z => z === x ? y : z); Q[b] = Q[b].map(z => z === y ? x : z);
        const c = toplam(Q); if (c < en - 1) { en = c; P = Q; iyilesti = true; }
      }
    }
    return { P, puan: en };
  }

  let enIyi = null;
  for (let k = kEnAz; k <= kEnCok; k++) {
    const r = bol(k), maliyet = r.puan + (k - 1) * AYAR.soforMaliyetDk * 60;
    if (!enIyi || maliyet < enIyi.maliyet) enIyi = { ...r, maliyet, k };
  }
  const gruplar = enIyi.P.filter(g => g.length).map(g => {
    const sira = bilgi(g).sira, v = varislar(sira, M);
    return {
      siparisler: sira.map(i => siparisler[i - 1]),
      varisDk: v.map(t => Math.max(1, Math.round(t / 60))),
      // sipariş verildiğinden teslime kadar tahmini toplam süre (şimdi yola çıkarsa)
      toplamBeklemeDk: v.map((t, j) => Math.round((yas[sira[j]] + t) / 60)),
      toplamDk: Math.round(v[v.length - 1] / 60),
    };
  });
  return { gruplar, kaynak, yedek: Math.max(0, soforSayisi - gruplar.length) };
}

// Bir çizgi ([lng, lat] noktaları) üzerinde baştan m metre ilerideki nokta
function cizgideNokta(coords, m) {
  for (let i = 1; i < coords.length; i++) {
    const a = { lng: coords[i - 1][0], lat: coords[i - 1][1] }, b = { lng: coords[i][0], lat: coords[i][1] }, L = mesafeM(a, b);
    if (m <= L) { const k = L ? m / L : 0; return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k }; }
    m -= L;
  }
  const s = coords[coords.length - 1]; return { lng: s[0], lat: s[1] };
}
// Canlı konum gelmiyorsa (iPhone'da uygulama arka planda) şoförün tahmini yeri:
// son bilinen noktadan sıradaki hedefe giden yol üzerinde, ortalama hızla ilerlemiş kabul edilir.
// Hedefi geçmez: teslim basılmadığına göre şoför en fazla sıradaki kapıdadır.
const TAHMIN_BASLA_SN = 45;
function tahminiKonum(son, coords, simdi = Date.now()) {
  const sn = Math.max(0, (simdi - son.ts) / 1000);
  return cizgideNokta(coords, sn * AYAR.ortHizKms / 3.6);
}

// Yoldaki şoförün dükkana tahmini dönüş süresi (dakika): kalan duraklar + dönüş yolu
function donusDk(konum, acik) {
  let m = 0, n = konum || DUKKAN;
  [...acik, DUKKAN].forEach(p => { m += yolM(n, p); n = p; });
  return dakika(m) + acik.length * Math.round(DURAK_SN / 60);
}

// Kısa "bip" sesi (tarayıcı, ses ancak bir dokunuştan sonra açılabilir)
let _sesCtx = null;
function sesiAc() { try { _sesCtx = _sesCtx || new (window.AudioContext || window.webkitAudioContext)(); _sesCtx.resume(); } catch (e) {} return !!_sesCtx; }
function bip(kez = 2) {
  if (!_sesCtx || _sesCtx.state !== "running") return;
  for (let i = 0; i < kez; i++) {
    const o = _sesCtx.createOscillator(), g = _sesCtx.createGain(), t = _sesCtx.currentTime + i * 0.22;
    o.frequency.value = 880; o.connect(g); g.connect(_sesCtx.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.start(t); o.stop(t + 0.2);
  }
}
const bugunAnahtar = (ts = Date.now()) => { const d = new Date(ts); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

function googleMapsLink(s) {
  return "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + encodeURIComponent(s.lat + "," + s.lng);
}
function wazeLink(s) { return "https://waze.com/ul?ll=" + encodeURIComponent(s.lat + "," + s.lng) + "&navigate=yes"; }
const telLink = t => "tel:" + String(t || "").replace(/[^\d+]/g, "");

// Harita işareti (yuvarlak + yazı)
function isaretEl(metin, renk, buyuk) {
  const el = document.createElement("div");
  el.className = "isaret" + (buyuk ? " buyuk" : "");
  el.style.background = renk;
  el.textContent = metin;
  return el;
}


// Örnek sipariş adresleri (test butonları için; gerçek sokaklar, örnek numaralar)
const ORNEK_SIPARISLER = [
  { adres: "Schoolstraat 18, 2290 Vorselaar", kaynak: "site", odeme: "odendi", lat: 51.2035, lng: 4.7745 },
  { adres: "Putakkerstraat 31, 2290 Vorselaar", kaynak: "telefon", odeme: "nakit", tutar: "34,50", tel: "+32 470 00 00 01", not: "Zil çalışmıyor / bel werkt niet", lat: 51.1958, lng: 4.7820 },
  { adres: "Lindendreef 4, 2290 Vorselaar", kaynak: "telefon", odeme: "odendi", lat: 51.2085, lng: 4.7790 },
  { adres: "Zavelstraat 11, 2290 Vorselaar", kaynak: "site", odeme: "odendi", lat: 51.1990, lng: 4.7660 },
  { adres: "Beeldekensstraat 9, 2290 Vorselaar", kaynak: "site", odeme: "nakit", tutar: "22,00", lat: 51.2060, lng: 4.7650 },
  { adres: "Van de Wervelaan 9, 2290 Vorselaar", kaynak: "kasa", odeme: "odendi", lat: 51.2005, lng: 4.7760 },
  { adres: "Markt 5, 2290 Vorselaar", kaynak: "telefon", odeme: "odendi", lat: 51.2022, lng: 4.7705 },
  { adres: "Pastoriestraat 14, 2243 Pulle", kaynak: "site", odeme: "odendi", lat: 51.2135, lng: 4.7180 },
  { adres: "Heirbaan 27, 2243 Pulle", kaynak: "telefon", odeme: "nakit", tutar: "38,00", tel: "+32 470 00 00 02", lat: 51.2170, lng: 4.7085 },
  { adres: "Kruisbaan 19, 2280 Grobbendonk", kaynak: "site", odeme: "odendi", lat: 51.1905, lng: 4.7360 },
];
