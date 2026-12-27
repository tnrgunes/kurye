// Kurye — DÜKKAN ekranı (tablet): bekleyen siparişler, yola çıkarma, harita, ekip, yönetim
// Akış: sipariş gelir (fotoğraf ya da elle) → dispeçer bekleyenlerden yola çıkacakları seçer →
// sistem en iyi teslim sırasını ve rotayı hesaplayıp çizer → şoför seçilir → Gönder → şoförün ekranına düşer.

function Dukkan(kok, ben) {
  let siparisler = {}, soforler = {}, durumlar = {}, bilgi = {}, dukkanlar = {};
  let sekme = "bekleyen", harita = null, haritaHazir = false, dukkanIsaret = null, bagli = true, sesAcik = false;
  const isaretler = {}, cizgiler = {}, son = {}, tahminYol = {};
  // secili: yola çıkarılacak siparişler · plan: en iyi sıra (arka planda gerçek yol süreleriyle hesaplanır)
  let secili = [], secilenSofor = "", plan = null, planImza = "", planHesap = false, ekDk = {}, planCizgi = null, sonSigdir = "", gonderiliyor = false;
  let gorulenler = null, akis = null, akisSira = 0, kapandi = false;
  const zamanlar = [];

  // ---------- Hesaplar ----------
  const liste = () => Object.values(siparisler || {});
  const yeniler = () => liste().filter(s => s.durum === "yeni").sort((a, b) => a.olusturma - b.olusturma);
  const rotasi = id => liste().filter(s => s.sofor === id && s.durum !== "yeni").sort((a, b) => a.sira - b.sira);
  const acikRota = id => rotasi(id).filter(s => s.durum === "atandi");
  const ekip = () => Object.entries(soforler || {}).filter(([, s]) => s.aktif).sort((a, b) => (a[1].olusturma || 0) - (b[1].olusturma || 0)).map(([id]) => id);
  const vardiyada = () => ekip().filter(id => (durumlar[id] || {}).aktif);
  const dukkandakiler = () => vardiyada().filter(id => !acikRota(id).length && (durumlar[id] || {}).dukkanda !== false);
  const renk = id => (soforler[id] || {}).renk || "#64748B";
  const ad = id => (soforler[id] || {}).ad || "?";
  const yeniMi = s => Date.now() - (s.olusturma || 0) < 90000;
  const yasDk = s => Math.max(0, Math.round((Date.now() - (s.olusturma || Date.now())) / 60000));
  const secimAnahtari = () => secili.slice().sort().join(",");
  const planGecerli = () => !!(plan && secili.length && plan.secim === secimAnahtari());
  const kisaAdres = a => String(a || "").replace(/,?\s*\b\d{4}\s+/, " · ");
  function tahmin(id) {
    const d = durumlar[id], acik = acikRota(id);
    if (!d || !acik.length) return null;
    const sonraki = acik[0], from = d.lat != null ? d : DUKKAN;
    const varis = (d.ts || Date.now()) + dakika(yolM(from, sonraki)) * 60000;
    return { sonraki, varis, gec: Date.now() > varis + 5 * 60000 };
  }

  // ---------- İskelet ----------
  function iskelet() {
    kok.innerHTML = `<div class="dukkan" data-sekme="${sekme}">
      <header class="ust">
        <div class="ad"><div class="logo">${LOGO}</div><div><b id="rAd">${esc(bilgi.ad || "")}</b><span class="ince">${t("dukkanEkrani")}</span></div></div>
        <div class="kpi" id="kpi"></div>
        <div class="saat sayi" id="saat"></div>
        <span id="cipler" class="satir"></span>
        <button class="ikonbtn" id="sesBtn" title="${esc(t("ses"))}" aria-label="${esc(t("ses"))}">${sesAcik ? "🔔" : "🔕"}</button>
        <div><button class="ikonbtn" id="menuBtn" aria-label="${esc(t("menu"))}">☰</button></div>
      </header>
      <div class="govde">
        <section class="panel sol" aria-label="${esc(t("bekleyen"))}">
          <div class="panel-bas"><h2>${t("bekleyen")} <small id="oneriSay"></small></h2>
            <button class="btn kucuk" id="onerBtn" title="${esc(t("onerAciklama"))}">✨ ${t("oner")}</button>
            <button class="btn ana kucuk" id="fotoBtn" title="${esc(t("fisOku"))}" aria-label="${esc(t("fisOku"))}">📷</button>
            <button class="btn ana kucuk" id="ekleBtn" title="${esc(t("yeniSiparis"))}" aria-label="${esc(t("yeniSiparis"))}">＋</button></div>
          <div id="notlar"></div><div id="oneriler" class="yigin"></div><div id="tepsi"></div>
        </section>
        <div id="harita"></div>
        <section class="panel sag" aria-label="${esc(t("ekip"))}">
          <div class="panel-bas"><h2>${t("ekip")} <small id="ekipSay"></small></h2><button class="btn kucuk" id="yonetBtn">${t("yonet")}</button></div>
          <div id="seritler" class="yigin"></div>
          <div class="panel-bas" style="margin-top:8px"><h2>${t("teslimEdilenler")} <small id="teslimOzet"></small></h2></div>
          <div id="teslimler"></div>
        </section>
      </div>
      <nav class="sekmeler">${["bekleyen", "harita", "ekip"].map(s => `<button data-sekme="${s}" aria-pressed="${s === sekme}">${t(s)}<span id="sekmeSay-${s}"></span></button>`).join("")}</nav>
    </div>`;
    Object.keys(son).forEach(k => delete son[k]);
    $("#ekleBtn").onclick = () => siparisPenceresi();
    $("#fotoBtn").onclick = () => siparisPenceresi({ foto: true });
    $("#onerBtn").onclick = oner;
    $("#yonetBtn").onclick = ekipPenceresi;
    $("#sesBtn").onclick = () => { sesAcik = !sesAcik; if (sesAcik && sesiAc()) setTimeout(() => bip(1), 50); $("#sesBtn").textContent = sesAcik ? "🔔" : "🔕"; bildir(sesAcik ? t("sesAcildi") : t("sesKapandi")); };
    $("#menuBtn").onclick = e => menuAc(e.currentTarget, [
      { ikon: "👥", metin: t("ekibiYonet"), f: ekipPenceresi },
      { ikon: "⚙️", metin: t("ayarlar"), f: ayarPenceresi },
      { ikon: "🗂️", metin: t("gunSonu"), f: arsivle },
      "-",
      { ikon: "🧪", metin: t("testOrnek"), f: ornekEkle },
      { ikon: "⏱️", metin: akis ? t("testAkisDurdur") : t("testAkis"), f: akisDegistir },
      ...(DEMO ? [{ ikon: "♻️", metin: t("demoSifirla"), f: () => { if (onayla(t("demoSifirlaOnay"))) Sistem.demoSifirla(); } }] : []),
      "-",
      { ikon: "🌐", metin: DIL === "tr" ? "Nederlands" : "Türkçe", f: () => { dilAyarla(DIL === "tr" ? "nl" : "tr"); App.dilDegisti(); } },
      { ikon: "↩︎", metin: t("cikis") + " · " + (ben.eposta || ""), f: () => Sistem.cikisYap() },
    ]);
    $$(".sekmeler [data-sekme]").forEach(b => b.onclick = () => {
      sekme = b.dataset.sekme; $(".dukkan").dataset.sekme = sekme;
      $$(".sekmeler [data-sekme]").forEach(x => x.setAttribute("aria-pressed", x.dataset.sekme === sekme));
      if (sekme === "harita" && harita) setTimeout(() => harita.resize(), 30);
    });
    haritaKur();
  }

  function haritaKur() {
    if (harita) { try { harita.remove(); } catch (e) {} harita = null; haritaHazir = false; Object.keys(isaretler).forEach(k => delete isaretler[k]); }
    if (!window.maplibregl) { $("#harita").innerHTML = `<div class="bos-durum" style="padding-top:30vh">${t("haritaYok")}</div>`; return; }
    try {
      harita = new maplibregl.Map({ container: "harita", style: HARITA_STIL, center: [DUKKAN.lng - 0.02, DUKKAN.lat], zoom: 12.6, attributionControl: { compact: true } });
      harita.on("load", () => {
        haritaHazir = true;
        harita.addSource("rotalar", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        harita.addLayer({ id: "rotalar-golge", type: "line", source: "rotalar", paint: { "line-color": "#000", "line-width": 8, "line-opacity": 0.35 } });
        harita.addLayer({ id: "rotalar", type: "line", source: "rotalar", paint: { "line-color": ["get", "renk"], "line-width": 4.5, "line-opacity": 0.95 } });
        // Seçilen siparişlerin planlanan rotası (kesik çizgi)
        harita.addSource("plan", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        harita.addLayer({ id: "plan-golge", type: "line", source: "plan", paint: { "line-color": "#000", "line-width": 9, "line-opacity": 0.4 } });
        harita.addLayer({ id: "plan", type: "line", source: "plan", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "renk"], "line-width": 5, "line-dasharray": [1.4, 1.6] } });
        ciz();
      });
      dukkanIsaret = new maplibregl.Marker({ element: isaretEl("🏪", null, "dukkan") }).setLngLat([DUKKAN.lng, DUKKAN.lat]).addTo(harita);
      const not = document.createElement("div"); not.className = "harita-not"; not.id = "haritaNot"; $("#harita").appendChild(not); delete son.haritaNot;
    } catch (e) { $("#harita").innerHTML = `<div class="bos-durum" style="padding-top:30vh">${t("haritaYok")}</div>`; }
  }
  function isaretKoy(anahtar, lngLat, metin, renk_, ek, tiklaId) {
    if (!harita) return;
    let m = isaretler[anahtar];
    if (!m) {
      const el = isaretEl(metin, renk_, ek);
      if (tiklaId) { el.style.cursor = "pointer"; el.addEventListener("click", e => { e.stopPropagation(); secimDegistir(tiklaId); }); }
      m = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(harita); isaretler[anahtar] = m;
    }
    // Not: className'i komple değiştirme — harita kütüphanesinin kendi sınıfları (konumlandırma) silinir
    const el = m.getElement(), ekler = (ek || "").split(" ").filter(Boolean);
    el.textContent = metin; el.style.background = renk_ || "";
    ["buyuk", "eski", "bekleyen", "tahmini"].forEach(c => el.classList.toggle(c, ekler.includes(c)));
    m.setLngLat(lngLat); m._kullanildi = true;
  }
  const yaz = (id, html) => { if (son[id] !== html) { const el = document.getElementById(id); if (el) { el.innerHTML = html; son[id] = html; return true; } } return false; };

  // ---------- Çizim ----------
  function ciz() {
    if (kapandi || !$(".dukkan")) return;
    const yeni = yeniler(), bos = dukkandakiler(), aktif = vardiyada(), herkes = ekip();
    $("#rAd").textContent = bilgi.ad || "";
    $("#saat").textContent = saat(Date.now());

    // Üst bilgi
    const bugun = liste().filter(s => s.durum === "teslim" && bugunAnahtar(s.teslimTs) === bugunAnahtar());
    const sureler = bugun.filter(s => s.olusturma).map(s => (s.teslimTs - s.olusturma) / 60000);
    const ort = sureler.length ? Math.round(sureler.reduce((a, b) => a + b, 0) / sureler.length) : null;
    const yolda = aktif.filter(id => acikRota(id).length).length;
    yaz("kpi", [[yeni.length, t("bekleyen")], [yolda, t("yolda")], [bugun.length, t("bugunTeslim")], [ort == null ? "–" : ort + "′", t("ortSure")]]
      .map(([v, e]) => `<div><b class="sayi">${v}</b><span>${e}</span></div>`).join(""));
    yaz("cipler", (DEMO ? `<span class="cip turuncu" title="${esc(t("demoAciklama"))}">${t("demo")}</span>` : "") + (bagli ? "" : `<span class="cip kirmizi"><i class="nokta"></i>${t("baglantiYok")}</span>`));
    yaz("sekmeSay-bekleyen", yeni.length ? ` · ${yeni.length}` : "");
    yaz("sekmeSay-ekip", aktif.length ? ` · ${aktif.length}` : "");

    // Bekleyen siparişler: dokunarak seç → sistem en iyi sırayı hesaplar
    const yeniIdler = new Set(yeni.map(x => x.id));
    secili = secili.filter(id => yeniIdler.has(id));
    if (secilenSofor && !herkes.includes(secilenSofor)) secilenSofor = "";
    planGuncelle(yeni);
    const planOk = planGecerli(), sNo = new Map();
    if (planOk) plan.sira.forEach((id, i) => sNo.set(id, i + 1));

    yaz("oneriSay", yeni.length ? String(yeni.length) : "");
    const notlar = [];
    if (yeni.length && !secili.length) notlar.push(t("secimIpucu"));
    if (planOk && plan.kaynak === "tahmin") notlar.push(t("notKusUcusu"));
    yaz("notlar", notlar.length ? `<div class="not-kutu">${notlar.map(esc).join("<br>")}</div>` : "");

    const kartlar = !yeni.length
      ? `<div class="bos-durum"><b>${t("bekleyenYok")}</b>${t("bekleyenYokAciklama")}</div>`
      : yeni.map(s => {
        const sec = secili.includes(s.id), ek = !sec && secili.length && ekDk[s.id] != null ? ekDk[s.id] : null;
        return `<article class="siparis ${sec ? "secili" : ""}" data-sec="${esc(s.id)}" role="checkbox" aria-checked="${sec}" tabindex="0">
          <span class="kutu" aria-hidden="true">${sec ? (sNo.get(s.id) || "✓") : ""}</span>
          <div class="bos"><div class="adr">${yeniMi(s) ? `<span class="yeni-rozet">${t("yeni")}</span>` : ""}${esc(s.adres)}</div>
            <div class="alt"><span>${kaynakMetni(s.kaynak)}</span><span class="para ${s.odeme === "nakit" ? "" : "ok"}">${odemeMetni(s)}</span>
              <span class="${yasDk(s) >= AYAR.hedefDk - 15 ? "gec" : ""}">${t("siparisOnce", { n: yasDk(s) })}</span>
              ${ek != null ? `<span class="ek ${ek <= 3 ? "iyi" : ek >= 8 ? "kotu" : ""}" title="${esc(t("ekAciklama"))}">+${ek} ${t("dk")}</span>` : ""}</div>
            ${s.not ? `<div class="alt uyari">✎ ${esc(s.not)}</div>` : ""}</div>
          <div class="islem"><button class="hazir" data-hazir="${esc(s.id)}" aria-pressed="${!!s.hazir}">${s.hazir ? t("hazirTamam") : t("hazirMi")}</button><button class="sil" data-sil="${esc(s.id)}">${t("sil")}</button></div>
        </article>`;
      }).join("");
    if (yaz("oneriler", kartlar)) {
      $$("#oneriler [data-sec]").forEach(k => {
        k.onclick = e => { if (!e.target.closest("button")) secimDegistir(k.dataset.sec); };
        k.onkeydown = e => { if ((e.key === " " || e.key === "Enter") && e.target === k) { e.preventDefault(); secimDegistir(k.dataset.sec); } };
      });
      $$("#oneriler [data-hazir]").forEach(b => b.onclick = () => { const x = siparisler[b.dataset.hazir]; if (x) Sistem.guncelle("siparisler/" + x.id, { hazir: !x.hazir, hazirTs: Date.now() }); });
      $$("#oneriler [data-sil]").forEach(b => b.onclick = () => { const x = siparisler[b.dataset.sil]; if (x && onayla(t("silOnay", { adres: x.adres }))) Sistem.sil("siparisler/" + x.id); });
    }

    // Yola çıkarma tepsisi: en iyi sıra, şoför seçimi, Gönder
    let tepsi = "";
    if (secili.length) {
      const sOk = (planOk ? plan.sira : secili).map(id => siparisler[id]).filter(Boolean);
      const hazirN = sOk.filter(x => x.hazir).length, sr = secilenSofor ? renk(secilenSofor) : "#FACC15";
      const suruculer = herkes.map(id => {
        const d = durumlar[id] || {}, ac = acikRota(id), dukkanda_ = bos.includes(id);
        const alt = dukkanda_ ? t("dukkanda") : !d.aktif ? t("vardiyaDisi") : t("donerDk", { dk: donusDk(d.lat != null ? d : null, ac) });
        return `<button class="surucu ${dukkanda_ ? "hazir-s" : ""}" data-surucu="${id}" style="--renk:${renk(id)}" aria-pressed="${id === secilenSofor}" ${d.aktif ? "" : "disabled"}><span class="av">${harf(ad(id))}</span><span class="bos"><b>${esc(ad(id))}</b><small>${alt}</small></span></button>`;
      }).join("");
      tepsi = `<section class="tepsi" style="--renk:${sr}" aria-label="${esc(t("yolaCikar"))}">
        <div class="satir"><b class="bos">${t("yolaCikiyor", { n: secili.length })}</b><span class="cip ${hazirN === sOk.length ? "yesil" : "turuncu"}">${hazirN}/${sOk.length} ${t("hazirKisa")}</span><button class="btn kucuk" id="temizle">${t("temizle")}</button></div>
        <ol class="onizleme">${sOk.map((x, i) => `<li><span class="sira">${planOk ? i + 1 : "·"}</span><span class="bos">${esc(kisaAdres(x.adres))}</span><span class="ince sayi">${planOk ? "~" + plan.varisDk[i] + " " + t("dk") : ""}</span></li>`).join("")}</ol>
        <div class="ince">${planOk ? t("planOzet", { dk: plan.toplamDk, d: plan.donusDk }) : t("hesaplaniyor")}</div>
        ${herkes.length ? `<div class="suruculer" role="group" aria-label="${esc(t("soforSec"))}">${suruculer}</div>` : `<div class="ince">${t("ekipBos")}</div>`}
        <button class="btn renkli genis gonder" id="gonderBtn" ${!planOk || !secilenSofor || gonderiliyor ? "disabled" : ""}>${secilenSofor ? t("gonderAd", { ad: esc(ad(secilenSofor)) }) + " →" : t("onceSoforSec")}</button>
      </section>`;
    }
    if (yaz("tepsi", tepsi)) {
      const tm = $("#temizle"); if (tm) tm.onclick = () => { secili = []; secilenSofor = ""; ciz(); };
      $$("#tepsi [data-surucu]").forEach(b => b.onclick = () => { secilenSofor = b.dataset.surucu; ciz(); });
      const g = $("#gonderBtn"); if (g) g.onclick = gonder;
    }

    // Ekip şeritleri
    yaz("ekipSay", herkes.length ? t("vardiyadaOzet", { n: aktif.length, t: herkes.length }) : "");
    const seritler = !herkes.length ? `<div class="bos-durum"><b>${t("ekipBosBaslik")}</b>${t("ekipBos")}<br><br><button class="btn ana" data-yonet>${t("soforEkle")}</button></div>`
      : herkes.map(id => {
        const d = durumlar[id] || {}, acik = acikRota(id), tah = tahmin(id);
        const bas = acik.length ? Math.min(...acik.map(x => x.atanma || 0)) : (d.cikis || 0);
        const tur = rotasi(id).filter(x => (x.atanma || 0) >= bas), teslim = tur.length - acik.length, n = tur.length;
        const konum = d.lat != null ? d : null;
        const durumMetni = !d.aktif ? t("vardiyaDisi") : acik.length ? t("yoldaDurum", { a: teslim, b: n, dk: donusDk(konum, acik) })
          : d.dukkanda === false ? t("donuyor", { dk: donusDk(konum, []) }) : t("dukkandaHazir");
        const canli = d.ts && Date.now() - d.ts < TAHMIN_BASLA_SN * 1000, yolda_ = acik.length || d.dukkanda === false;
        const cip = !d.aktif ? "" : canli ? `<span class="cip yesil" title="${esc(t("sonKonum"))}"><i class="nokta nabiz"></i>${onceSure(d.ts)}</span>`
          : yolda_ ? `<span class="cip turuncu" title="${esc(t("tahminiAciklama"))}">≈ ${onceSure(d.ts)}</span>`
          : `<span class="cip" title="${esc(t("sonKonum"))}">${onceSure(d.ts)}</span>`;
        let iz = "";
        if (d.aktif && n && (acik.length || d.dukkanda === false)) {
          const adim = 100 / (n + 1), araba = acik.length ? (teslim + 0.5) * adim : (n + 0.5) * adim;
          iz = `<div class="iz" aria-hidden="true"><span class="dolu" style="width:${araba}%"></span><span class="d ev" style="left:0"></span>${tur.map((x, i) => `<span class="d ${x.durum === "teslim" ? "ok" : ""}" style="left:${(i + 1) * adim}%"></span>`).join("")}<span class="d ev" style="left:100%"></span><span class="araba" style="left:${araba}%">🚗</span></div>`;
        }
        const geriAl = acik.length && tur.every(x => x.durum === "atandi");
        return `<div class="serit ${tah && tah.gec ? "gecikiyor" : ""} ${!d.aktif ? "kapali" : ""}" style="--renk:${renk(id)}">
          <div class="satir"><span class="av">${harf(ad(id))}</span><div class="bos"><b>${esc(ad(id))}</b><div class="ince">${durumMetni}</div></div>${cip}</div>
          ${iz}
          ${tah ? `<div class="ince ${tah.gec ? "uyari" : ""}">→ ${esc(tah.sonraki.adres)} · ${t("tahminiVaris")} ${saat(tah.varis)}${tah.gec ? " · " + t("gecikiyor") : ""}</div>` : ""}
          ${geriAl ? `<div class="satir"><span class="ince bos">${t("geriAlAciklama")}</span><button class="btn kucuk" data-gerial="${id}">${t("rotayiGeriAl")}</button></div>` : ""}
        </div>`;
      }).join("");
    if (yaz("seritler", seritler)) {
      $$("#seritler [data-yonet]").forEach(b => b.onclick = ekipPenceresi);
      $$("#seritler [data-gerial]").forEach(b => b.onclick = () => rotaGeriAl(b.dataset.gerial));
    }

    // Teslim edilenler
    yaz("teslimOzet", bugun.length ? t("teslimOzet", { n: bugun.length }) : "");
    const tes = liste().filter(s => s.durum === "teslim").sort((a, b) => b.teslimTs - a.teslimTs).slice(0, 8);
    yaz("teslimler", !tes.length ? `<div class="bos-durum">${t("teslimYok")}</div>` : `<div class="serit" style="gap:0">${tes.map(s => {
      const uzak = s.teslimUzaklik != null && s.teslimUzaklik > AYAR.uzakTeslimM, sure = s.olusturma ? Math.round((s.teslimTs - s.olusturma) / 60000) : null;
      return `<div class="satir" style="padding:7px 0"><span class="av" style="--renk:${renk(s.sofor)};width:24px;height:24px;font-size:11px">✓</span><span class="bos" style="font-size:13.5px">${esc(s.adres)}${uzak ? `<br><span class="ince uyari">${t("uzakTeslim", { m: Math.round(s.teslimUzaklik) })}</span>` : ""}</span><span class="ince sayi">${saat(s.teslimTs)}${sure != null ? ` · ${sure}′` : ""}</span></div>`;
    }).join("")}</div>`);

    haritaCiz(bos, planOk);
  }

  function haritaCiz(bos, planOk) {
    if (!harita) return;
    Object.values(isaretler).forEach(m => m._kullanildi = false);
    // Bekleyenler: seçilenler sıra numarasıyla, diğerleri gri (seçim varken "+dk" ile). Dokununca seçilir.
    const sNo = new Map(), pr = secilenSofor ? renk(secilenSofor) : "#FACC15";
    if (planOk) plan.sira.forEach((id, i) => sNo.set(id, i + 1));
    yeniler().forEach(s => {
      const sec = secili.includes(s.id), ek = secili.length && ekDk[s.id] != null ? "+" + ekDk[s.id] : "";
      isaretKoy("s" + s.id, [s.lng, s.lat], sec ? String(sNo.get(s.id) || "✓") : ek, sec ? pr : null, sec ? "" : "bekleyen", s.id);
    });
    // Planlanan rota (dükkan → 1 → 2 → 3), gerçek yollar üzerinde
    let planHat = [];
    if (planOk) {
      const noktalar = [DUKKAN, ...plan.sira.map(id => siparisler[id]).filter(Boolean)], key = noktalar.map(p => p.lat + "," + p.lng).join(";");
      if (!planCizgi || planCizgi.key !== key) {
        planCizgi = { key, coords: noktalar.map(p => [p.lng, p.lat]) };
        yolCizgisi(noktalar).then(c => { if (planCizgi && planCizgi.key === key) { planCizgi.coords = c; ciz(); } });
      }
      planHat = [{ type: "Feature", properties: { renk: pr }, geometry: { type: "LineString", coordinates: planCizgi.coords } }];
      if (plan.secim !== sonSigdir) { // yeni seçimde haritayı rotaya yaklaştır
        sonSigdir = plan.secim;
        const bnd = new maplibregl.LngLatBounds(); noktalar.forEach(p => bnd.extend([p.lng, p.lat]));
        try { harita.fitBounds(bnd, { padding: 90, maxZoom: 15, duration: 600 }); } catch (e) {}
      }
    } else sonSigdir = "";
    const hatlar = []; let tahminVar = false;
    ekip().forEach(id => {
      const acik = acikRota(id), d = durumlar[id] || {}, r = renk(id);
      acik.forEach((o, j) => isaretKoy("s" + o.id, [o.lng, o.lat], String(j + 1), r));
      // Dükkanda bekleyenler tek tek çizilmez (üst üste binerdi); dükkan işaretinde sayı olarak görünür
      const bayat = d.aktif && d.lat != null && !bos.includes(id) && Date.now() - (d.ts || 0) > TAHMIN_BASLA_SN * 1000;
      if (d.aktif && d.lat != null && !bos.includes(id)) isaretKoy("d" + id, [d.lng, d.lat], ad(id), r, "buyuk" + (bayat ? " eski" : ""));
      // Canlı konum gelmiyorsa: rota üzerinde tahmini konum (kesik çizgili işaret)
      const hedef = acik[0] || (d.dukkanda === false ? DUKKAN : null);
      if (bayat && hedef && mesafeM(d, hedef) > 60) {
        const key = d.ts + "|" + hedef.lat + "," + hedef.lng;
        if (!tahminYol[id] || tahminYol[id].key !== key) {
          tahminYol[id] = { key, coords: [[d.lng, d.lat], [hedef.lng, hedef.lat]] };
          yolCizgisi([d, hedef]).then(c => { if (tahminYol[id] && tahminYol[id].key === key) tahminYol[id].coords = c; });
        }
        const p = tahminiKonum(d, tahminYol[id].coords);
        isaretKoy("t" + id, [p.lng, p.lat], "≈ " + ad(id), r, "buyuk tahmini");
        tahminVar = true;
      }
      if (acik.length) {
        const noktalar = [DUKKAN, ...acik], key = noktalar.map(p => p.lat + "," + p.lng).join(";");
        if (!cizgiler[id] || cizgiler[id].key !== key) {
          cizgiler[id] = { key, coords: noktalar.map(p => [p.lng, p.lat]) };
          yolCizgisi(noktalar).then(c => { if (cizgiler[id] && cizgiler[id].key === key) { cizgiler[id].coords = c; ciz(); } });
        }
        hatlar.push({ type: "Feature", properties: { renk: r }, geometry: { type: "LineString", coordinates: cizgiler[id].coords } });
      }
    });
    if (dukkanIsaret) {
      const el = dukkanIsaret.getElement();
      el.textContent = bos.length ? "🏪 " + bos.length : "🏪";
      el.title = bos.length ? t("dukkanda") + ": " + bos.map(ad).join(", ") : (bilgi.ad || "");
      dukkanIsaret.setLngLat([DUKKAN.lng, DUKKAN.lat]);
    }
    Object.entries(isaretler).forEach(([k, m]) => { if (!m._kullanildi) { m.remove(); delete isaretler[k]; } });
    yaz("haritaNot", tahminVar ? `<div class="cip">${t("tahminLejant")}</div>` : "");
    if (haritaHazir) { harita.getSource("rotalar").setData({ type: "FeatureCollection", features: hatlar }); harita.getSource("plan").setData({ type: "FeatureCollection", features: planHat }); }
  }

  // ---------- Eylemler ----------
  function secimDegistir(id) {
    if (!siparisler[id] || siparisler[id].durum !== "yeni") return;
    secili = secili.includes(id) ? secili.filter(x => x !== id) : [...secili, id];
    if (secili.length && !secilenSofor) { const b = dukkandakiler(); if (b.length) secilenSofor = b[0]; }
    if (!secili.length) secilenSofor = "";
    ciz();
  }
  // Seçilen siparişler için en iyi teslim sırası (6 durağa kadar bütün sıralamalar denenir) +
  // seçilmeyen her sipariş eklenirse son teslimin kaç dakika uzayacağı ("+3 dk" ipucu)
  function planGuncelle(yeni) {
    const secim = secimAnahtari();
    const imza = secim + "|" + yeni.map(x => x.id).join(",") + "|" + Math.floor(Date.now() / 60000) + "|" + DUKKAN.lat + "," + DUKKAN.lng;
    if (imza === planImza || planHesap) return;
    planImza = imza;
    if (!secili.length) { plan = null; ekDk = {}; return; }
    planHesap = true;
    (async () => {
      const { M, kaynak } = await sureMatrisi([DUKKAN, ...yeni]);
      const yer = new Map(yeni.map((x, i) => [x.id, i + 1]));
      const yas = [0, ...yeni.map(x => Math.max(0, (Date.now() - (x.olusturma || Date.now())) / 1000))];
      const secIdx = secili.map(id => yer.get(id)).filter(Boolean);
      if (!secIdx.length) return;
      const sira = enIyiSira(secIdx, M, yas), v = varislar(sira, M), sonV = v[v.length - 1];
      const ek = {};
      if (secIdx.length < 7) yeni.forEach((x, i) => {
        if (secili.includes(x.id)) return;
        const s2 = enIyiSira([...secIdx, i + 1], M, yas), v2 = varislar(s2, M);
        ek[x.id] = Math.max(0, Math.round((v2[v2.length - 1] - sonV) / 60));
      });
      plan = { secim, kaynak, sira: sira.map(i => yeni[i - 1].id), varisDk: v.map(x => Math.max(1, Math.round(x / 60))), toplamDk: Math.round(sonV / 60), donusDk: Math.round((sonV + DURAK_SN + M[sira[sira.length - 1]][0]) / 60) };
      ekDk = ek;
    })().catch(e => console.warn(e)).finally(() => { planHesap = false; ciz(); });
  }
  // "Öner": tecrübeli dispeçer gibi, en uzun bekleyen siparişin çevresinden mantıklı bir paket seç
  async function oner() {
    const yeni = yeniler(); if (!yeni.length) return bildir(t("bekleyenYok"));
    const bos = dukkandakiler();
    const r = await grupla(yeni, Math.max(1, bos.length), Date.now());
    if (!r.gruplar.length) return;
    const G = r.gruplar.find(g => g.siparisler.some(x => x.id === yeni[0].id)) || r.gruplar[0];
    secili = G.siparisler.map(x => x.id);
    if (!secilenSofor && bos.length) secilenSofor = bos[0];
    ciz(); bildir(t("onerildi", { n: secili.length }));
  }
  async function gonder() {
    if (!planGecerli() || !secilenSofor || gonderiliyor) return;
    gonderiliyor = true;
    const sofor = secilenSofor, ids = plan.sira.slice(), mevcut = acikRota(sofor).length, toplu = {}, simdi = Date.now();
    ids.forEach((id, j) => Object.assign(toplu, { [id + "/durum"]: "atandi", [id + "/sofor"]: sofor, [id + "/sira"]: mevcut + j + 1, [id + "/atanma"]: simdi }));
    try {
      await Sistem.guncelle("siparisler", toplu);
      await Sistem.guncelle("durum/" + sofor, { dukkanda: false, cikis: simdi });
      secili = []; secilenSofor = ""; plan = null;
      bildir(t("gonderildi", { ad: ad(sofor), n: ids.length }));
    } catch (e) { bildir(hataMetni(e)); }
    gonderiliyor = false; ciz();
  }
  async function rotaGeriAl(id, sor = true) {
    const acik = acikRota(id);
    if (sor && !onayla(t("geriAlOnay", { ad: ad(id), n: acik.length }))) return;
    const toplu = {};
    acik.forEach(s => Object.assign(toplu, { [s.id + "/durum"]: "yeni", [s.id + "/sofor"]: null, [s.id + "/sira"]: null, [s.id + "/atanma"]: null }));
    await Sistem.guncelle("siparisler", toplu);
    await Sistem.guncelle("durum/" + id, { dukkanda: true });
  }
  async function arsivle() {
    const tes = liste().filter(s => s.durum === "teslim");
    if (!tes.length) return bildir(t("arsivBos"));
    if (!onayla(t("arsivOnay", { n: tes.length }))) return;
    const toplu = {};
    tes.forEach(s => { toplu["arsiv/" + bugunAnahtar(s.teslimTs) + "/" + s.id] = s; toplu["siparisler/" + s.id] = null; });
    await Sistem.guncelle("", toplu); bildir(t("arsivlendi", { n: tes.length }));
  }

  // ---------- Pencereler ----------
  // Yeni sipariş: fiş fotoğrafından (tablet kamerası, yazı tanıma tablette) ya da elle
  function siparisPenceresi(sec = {}) {
    let kaynak = sec.foto ? "site" : "telefon", odeme = "odendi", siparisNo = null;
    const p = pencere(t("yeniSiparis"), `<form class="yigin" id="sForm">
      <div class="foto-kutu"><img id="fImg" alt="" hidden><div class="bos" style="grid-column:${"auto / span 2"}" id="fSag">
        <button type="button" class="btn ana" id="fBtn">📷 ${t("fisFotografi")}</button>
        <div class="ince" id="fDurum" style="margin-top:6px">${t("fisIpucu")}</div>
        <div class="ilerleme-cubuk" id="fCubuk" hidden><i></i></div></div></div>
      <input type="file" accept="image/*" capture="environment" id="fDosya" hidden>
      <label class="alan"><span>${t("adres")}</span><input id="sAdres" required placeholder="Heirbaan 27, Pulle" autocomplete="off"></label>
      <div class="secmeli" id="sAdaylar" hidden></div>
      <div class="alan"><span>${t("kaynak")}</span><div class="secmeli" id="sKaynak">${["telefon", "site", "kasa", "diger"].map(k => `<button type="button" data-k="${k}" aria-pressed="${k === kaynak}">${kaynakMetni(k)}</button>`).join("")}</div></div>
      <div class="alan"><span>${t("odeme")}</span><div class="satir"><div class="secmeli" id="sOdeme">${["odendi", "nakit"].map(k => `<button type="button" data-o="${k}" aria-pressed="${k === odeme}">${t(k)}</button>`).join("")}</div><input id="sTutar" placeholder="€ 0,00" inputmode="decimal" hidden style="max-width:130px"></div></div>
      <div class="ikili"><label class="alan"><span>${t("musteriAdi")}</span><input id="sMusteri" autocomplete="off"></label><label class="alan"><span>${t("telefon")}</span><input id="sTel" type="tel" placeholder="+32 …"></label></div>
      <label class="alan"><span>${t("not")}</span><input id="sNot" placeholder="${esc(t("notOrnek"))}"></label>
      <details class="ham" id="fHam" hidden><summary>${t("okunanMetin")}</summary><pre></pre></details>
      <div class="hata" id="sMesaj" role="alert"></div>
      <button class="btn ana genis" type="submit">${t("ekle")}</button></form>`);
    const el = p.el;
    const kaynakSec = k => { kaynak = k; $$("#sKaynak [data-k]", el).forEach(x => x.setAttribute("aria-pressed", x.dataset.k === k)); };
    const odemeSec = o => { odeme = o; $$("#sOdeme [data-o]", el).forEach(x => x.setAttribute("aria-pressed", x.dataset.o === o)); $("#sTutar", el).hidden = o !== "nakit"; };
    $$("#sKaynak [data-k]", el).forEach(b => b.onclick = () => kaynakSec(b.dataset.k));
    $$("#sOdeme [data-o]", el).forEach(b => b.onclick = () => odemeSec(b.dataset.o));
    $$("input", el).forEach(i => i.addEventListener("input", () => i.classList.remove("kontrol")));

    // Fotoğraf → yazı tanıma → alanları doldur (dispeçer kontrol edip düzeltir)
    const dosya = $("#fDosya", el), durum = $("#fDurum", el), cubuk = $("#fCubuk", el);
    $("#fBtn", el).onclick = () => dosya.click();
    dosya.onchange = async () => {
      const f = dosya.files && dosya.files[0]; if (!f) return;
      $("#fBtn", el).disabled = true; cubuk.hidden = false; cubuk.firstElementChild.style.width = "3%";
      durum.className = "ince"; durum.textContent = FisOkuYZ.acikMi() ? t("yzOkuyor") : FisOku.hazirMi() ? t("fisOkunuyor", { p: 0 }) : t("ocrHazirlaniyor");
      try {
        const bedava = () => FisOku.oku(f, x => { cubuk.firstElementChild.style.width = Math.max(3, Math.round(x * 100)) + "%"; durum.textContent = t("fisOkunuyor", { p: Math.round(x * 100) }); });
        // Tablette yapay zekâ anahtarı varsa önce onunla oku; hata olursa bedava okumaya dön
        let r;
        if (FisOkuYZ.acikMi()) {
          cubuk.firstElementChild.style.width = "50%";
          try { r = await FisOkuYZ.oku(f); } catch (e) { console.warn("YZ okuma olmadı:", e); durum.textContent = t("yzOlmadi"); r = await bedava(); }
        } else r = await bedava();
        const img = $("#fImg", el); img.src = r.onizleme; img.hidden = false; $("#fSag", el).style.gridColumn = "";
        $("#fHam pre", el).textContent = r.metin; $("#fHam", el).hidden = false;
        const doldur = (id, v) => { if (v) { const i = $(id, el); i.value = v; i.classList.add("kontrol"); } };
        doldur("#sAdres", r.adres); doldur("#sTel", r.tel); doldur("#sNot", r.not); doldur("#sMusteri", r.musteri);
        if (r.telSupheli) { $("#sTel", el).classList.remove("kontrol"); $("#sTel", el).classList.add("supheli"); }
        if (r.odeme) odemeSec(r.odeme);
        if (r.odeme === "nakit") doldur("#sTutar", r.tutar);
        kaynakSec("site"); siparisNo = r.no;
        const ad = $("#sAdaylar", el);
        ad.hidden = (r.adresAdaylari || []).length < 2;
        ad.innerHTML = (r.adresAdaylari || []).map(a => `<button type="button" aria-pressed="${a === r.adres}">${esc(a)}</button>`).join("");
        $$("button", ad).forEach(b => b.onclick = () => { $("#sAdres", el).value = b.textContent; $$("button", ad).forEach(x => x.setAttribute("aria-pressed", x === b)); });
        durum.className = r.adres && !r.kaliteUyari ? "uyari" : "hata";
        durum.textContent = (r.kaliteUyari ? t(r.kaliteUyari === "bulanik" ? "fisBulanik" : "fisKaranlik") + " " : "")
          + (r.adres ? t("fisOkundu") + (r.no ? ` · #${r.no}` : "") : t("fisAdresYok")) + (r.kaynak === "yz" ? " · " + t("yzEtiket") : "");
        if (!r.adres) $("#sAdres", el).focus();
      } catch (err) { durum.className = "hata"; durum.textContent = err.message || t("fisOkunamadi"); }
      cubuk.hidden = true; $("#fBtn", el).disabled = false; $("#fBtn", el).textContent = "📷 " + t("tekrarCek"); dosya.value = "";
    };
    if (sec.foto) dosya.click(); // 📷 düğmesiyle açıldıysa kamera hemen açılsın

    $("#sForm", el).onsubmit = async e => {
      e.preventDefault(); const b = $("[type=submit]", el); b.disabled = true;
      const m = $("#sMesaj", el);
      if (siparisNo && liste().some(x => x.no === siparisNo) && !onayla(t("ayniSiparisVar", { no: siparisNo }))) { b.disabled = false; return; }
      m.className = "uyari"; m.textContent = t("adresAraniyor");
      try {
        const adres = $("#sAdres", el).value.trim(), k = await adresBul(adres);
        if (mesafeM(DUKKAN, k) > 25000) throw new Error(t("bolgeDisi"));
        await Sistem.ekle("siparisler", { adres, kaynak, odeme, tutar: odeme === "nakit" ? ($("#sTutar", el).value.trim() || null) : null, tel: $("#sTel", el).value.trim() || null, not: $("#sNot", el).value.trim() || null, musteri: $("#sMusteri", el).value.trim() || null, no: siparisNo || null, lat: k.lat, lng: k.lng, durum: "yeni", olusturma: Date.now() });
        p.kapat(); bildir(t("siparisEklendi"));
      } catch (err) { m.className = "hata"; m.textContent = err.code ? hataMetni(err) : err.message; b.disabled = false; }
    };
  }

  function ekipPenceresi() {
    const kullanilanRenkler = Object.values(soforler).map(s => s.renk);
    let rol = "sofor", secRenk = SOFOR_RENKLERI.find(r => !kullanilanRenkler.includes(r)) || SOFOR_RENKLERI[0], duzenlenen = null;
    const p = pencere(t("ekibiYonet"), `<div id="ekipIcerik"></div>`);
    const icerik = $("#ekipIcerik", p.el);
    function ciz_() {
      const tum = Object.entries(soforler).sort((a, b) => (b[1].aktif - a[1].aktif) || ((a[1].olusturma || 0) - (b[1].olusturma || 0)));
      icerik.innerHTML = `
        <div class="etiket">${t("soforler")}</div>
        <div>${!tum.length ? `<div class="ince" style="padding:10px 0">${t("ekipBos")}</div>` : tum.map(([id, s]) => duzenlenen === id ? `
          <form class="kisi yigin" data-duzen="${id}" style="align-items:stretch">
            <label class="alan"><span>${t("ad")}</span><input name="ad" value="${esc(s.ad)}" required></label>
            <div class="renkler">${SOFOR_RENKLERI.map(r => `<button type="button" data-r="${r}" aria-pressed="${r === s.renk}" style="background:${r}" aria-label="${r}"></button>`).join("")}</div>
            <div class="satir"><button class="btn ana kucuk" type="submit">${t("kaydet")}</button><button class="btn kucuk" type="button" data-iptal>${t("vazgec")}</button></div>
          </form>` : `
          <div class="kisi" style="--renk:${s.renk}${s.aktif ? "" : ";opacity:.55"}"><span class="av">${harf(s.ad)}</span>
            <div class="bilgi"><b>${esc(s.ad)}</b><span class="ince">${esc(s.eposta || "")}${s.aktif ? "" : " · " + t("hesapKapali")}</span></div>
            <button class="btn kucuk" data-duzenle="${id}">${t("duzenle")}</button>
            <button class="btn kucuk ${s.aktif ? "tehlike" : ""}" data-aktif="${id}">${s.aktif ? t("hesabiKapat") : t("hesabiAc")}</button></div>`).join("")}</div>
        ${Object.keys(dukkanlar).length ? `<div class="etiket" style="margin-top:16px">${t("dukkanHesaplari")}</div><div>${Object.entries(dukkanlar).map(([id, d]) => `<div class="kisi"><span class="av" style="background:var(--sari)">🏪</span><div class="bilgi"><b>${esc(d.ad || "")}${id === ben.uid ? ` <span class="ince">(${t("sen")})</span>` : ""}</b><span class="ince">${esc(d.eposta || "")}</span></div></div>`).join("")}</div>` : ""}
        <div class="etiket" style="margin-top:18px">${t("yeniHesap")}</div>
        <form class="yigin" id="hForm" style="margin-top:10px">
          <div class="secmeli" id="hRol">${["sofor", "dukkan"].map(r => `<button type="button" data-rol="${r}" aria-pressed="${r === rol}">${t(r === "sofor" ? "rolSofor" : "rolDukkan")}</button>`).join("")}</div>
          <div class="ikili"><label class="alan"><span>${t("ad")}</span><input id="hAd" required placeholder="${rol === "sofor" ? "Görkem" : "Kasa"}"></label>
          <label class="alan"><span>${t("eposta")}</span><input id="hEposta" type="email" required placeholder="gorkem@…"></label></div>
          <label class="alan"><span>${t("geciciSifre")}</span><div class="satir"><input id="hSifre" required minlength="6" value="${sifreUret()}" class="sayi"><button class="btn kucuk" type="button" id="hYeniSifre" title="${esc(t("yeniSifreUret"))}">↻</button></div></label>
          ${rol === "sofor" ? `<div class="alan"><span>${t("renk")}</span><div class="renkler" id="hRenk">${SOFOR_RENKLERI.map(r => `<button type="button" data-r="${r}" aria-pressed="${r === secRenk}" style="background:${r}" aria-label="${r}"></button>`).join("")}</div></div>` : ""}
          <div class="hata" id="hMesaj" role="alert"></div>
          <button class="btn ana genis" type="submit">${t("hesapAcDugme")}</button>
        </form>
        <div id="hSonuc"></div>`;
      $$("[data-aktif]", icerik).forEach(b => b.onclick = async () => {
        const id = b.dataset.aktif, s = soforler[id];
        const acikN = s.aktif ? acikRota(id).length : 0;
        if (s.aktif && !onayla(acikN ? t("kapatAcikRotaOnay", { ad: s.ad, n: acikN }) : t("kapatOnay", { ad: s.ad }))) return;
        if (acikN) await rotaGeriAl(id, false); // yoldaki teslim edilmemiş siparişler bekleyene döner
        await Sistem.guncelle("soforler/" + id, { aktif: !s.aktif });
        if (s.aktif) await Sistem.guncelle("durum/" + id, { aktif: false });
      });
      $$("[data-duzenle]", icerik).forEach(b => b.onclick = () => { duzenlenen = b.dataset.duzenle; ciz_(); });
      $$("[data-duzen]", icerik).forEach(f => {
        let r = soforler[f.dataset.duzen].renk;
        $$("[data-r]", f).forEach(b => b.onclick = () => { r = b.dataset.r; $$("[data-r]", f).forEach(x => x.setAttribute("aria-pressed", x === b)); });
        $("[data-iptal]", f).onclick = () => { duzenlenen = null; ciz_(); };
        f.onsubmit = async e => { e.preventDefault(); await Sistem.guncelle("soforler/" + f.dataset.duzen, { ad: f.ad.value.trim(), renk: r }); duzenlenen = null; };
      });
      $$("#hRol [data-rol]", icerik).forEach(b => b.onclick = () => { rol = b.dataset.rol; ciz_(); });
      $$("#hRenk [data-r]", icerik).forEach(b => b.onclick = () => { secRenk = b.dataset.r; $$("#hRenk [data-r]", icerik).forEach(x => x.setAttribute("aria-pressed", x === b)); });
      $("#hYeniSifre", icerik).onclick = () => { $("#hSifre", icerik).value = sifreUret(); };
      $("#hForm", icerik).onsubmit = async e => {
        e.preventDefault(); const b = $("#hForm [type=submit]", icerik); b.disabled = true;
        const v = { ad: $("#hAd", icerik).value.trim(), eposta: $("#hEposta", icerik).value.trim(), sifre: $("#hSifre", icerik).value.trim(), rol, renk: secRenk };
        try {
          await Sistem.hesapAc(v);
          const adres = location.origin + location.pathname;
          const metin = `${t("kimlikBaslik")}\n${adres}\n${t("eposta")}: ${v.eposta}\n${t("sifre")}: ${v.sifre}`;
          secRenk = SOFOR_RENKLERI.find(r => !Object.values(soforler).map(s => s.renk).concat(v.renk).includes(r)) || secRenk;
          ciz_();
          $("#hSonuc", icerik).innerHTML = `<div class="yigin" style="margin-top:14px"><div class="cip yesil">✓ ${t("hesapAcildi", { ad: esc(v.ad) })}</div>
            <div class="ince">${t("kimlikVer")}</div><div class="kimlik">${esc(adres)}<br>${t("eposta")}: <b>${esc(v.eposta)}</b><br>${t("sifre")}: <b>${esc(v.sifre)}</b></div>
            <button class="btn" id="kopyala">${t("kopyala")}</button></div>`;
          $("#hSonuc", icerik).scrollIntoView({ behavior: "smooth", block: "center" });
          $("#kopyala", icerik).onclick = async () => { try { await navigator.clipboard.writeText(metin); bildir(t("kopyalandi")); } catch (e) { bildir(t("kopyalanamadi")); } };
        } catch (err) { $("#hMesaj", icerik).textContent = hataMetni(err); b.disabled = false; }
      };
    }
    ciz_();
    ekipPenceresi.yenile = () => { if (document.body.contains(p.el) && !duzenlenen && !$("#hSonuc", icerik).innerHTML && !p.el.contains(document.activeElement)) ciz_(); };
  }

  function ayarPenceresi() {
    const p = pencere(t("ayarlar"), `<form class="yigin" id="aForm">
      <div class="etiket">${t("restoran")}</div>
      <label class="alan"><span>${t("restoranAdi")}</span><input id="aAd" required value="${esc(bilgi.ad || "")}"></label>
      <label class="alan"><span>${t("restoranAdresi")}</span><input id="aAdres" required value="${esc(bilgi.adres || "")}"></label>
      <div class="etiket" style="margin-top:8px">${t("gruplama")}</div>
      <label class="alan"><span>${t("ayarMax")}</span><input id="aMax" type="number" min="1" max="8" value="${AYAR.maxSiparis}"></label>
      <label class="alan"><span>${t("ayarMaliyet")}</span><input id="aMaliyet" type="number" min="0" max="30" value="${AYAR.soforMaliyetDk}"><span class="ince">${t("ayarMaliyetAciklama")}</span></label>
      <label class="alan"><span>${t("ayarHedef")}</span><input id="aHedef" type="number" min="15" max="120" value="${AYAR.hedefDk}"><span class="ince">${t("ayarHedefAciklama")}</span></label>
      <div class="etiket" style="margin-top:8px">${t("yzBaslik")}</div>
      <p class="ince" style="margin:0">${t("yzAciklama")}</p>
      <label class="alan"><span>${t("yzAnahtar")}</span><input id="aYzAnahtar" type="password" autocomplete="off" placeholder="${FisOkuYZ.anahtarVarMi() ? "••••••••  (" + esc(t("yzKayitli")) + ")" : "sk-ant-…"}"></label>
      <label class="alan"><span>${t("yzModel")}</span><select id="aYzModel">${YZ.modeller.map(m => `<option value="${m.id}" ${m.id === FisOkuYZ.model() ? "selected" : ""}>${esc(m.ad)}</option>`).join("")}</select><span class="ince">${t("yzModelAciklama")}</span></label>
      ${FisOkuYZ.anahtarVarMi() ? `<button class="btn kucuk tehlike" type="button" id="aYzSil">${t("yzKapat")}</button>` : ""}
      <div class="hata" id="aMesaj" role="alert"></div>
      <button class="btn ana genis" type="submit">${t("kaydet")}</button></form>`);
    const ys = $("#aYzSil", p.el); if (ys) ys.onclick = () => { FisOkuYZ.ayarla(""); p.kapat(); bildir(t("yzKapandi")); };
    const el = p.el;
    $("#aForm", el).onsubmit = async e => {
      e.preventDefault(); const b = $("[type=submit]", el); b.disabled = true;
      try {
        const adres = $("#aAdres", el).value.trim(), yeniBilgi = { ad: $("#aAd", el).value.trim(), adres };
        if (adres !== bilgi.adres) { const k = await adresBul(adres); yeniBilgi.lat = k.lat; yeniBilgi.lng = k.lng; }
        const sinir = (v, a, b_) => Math.min(b_, Math.max(a, Math.round(+v || 0)));
        await Sistem.guncelle("bilgi", yeniBilgi);
        // Yapay zekâ anahtarı sadece bu cihazda saklanır (veritabanına yazılmaz)
        const yzA = $("#aYzAnahtar", el).value.trim();
        FisOkuYZ.ayarla(yzA ? yzA : undefined, $("#aYzModel", el).value);
        await Sistem.yaz("ayarlar", { maxSiparis: sinir($("#aMax", el).value, 1, 8), soforMaliyetDk: sinir($("#aMaliyet", el).value, 0, 30), hedefDk: sinir($("#aHedef", el).value, 15, 120) });
        p.kapat(); bildir(t("kaydedildi"));
      } catch (err) { $("#aMesaj", el).textContent = err.code ? hataMetni(err) : err.message; b.disabled = false; }
    };
  }

  // ---------- Test araçları ----------
  // Gerçekçi test: aynı anda 5 sipariş (dükkanda genelde 4-6 bekleyen olur), farklı yaşlarda
  async function ornekEkle() {
    bildir(t("ornekEkleniyor"), 3000);
    const karisik = ORNEK_SIPARISLER.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    for (const [i, s] of karisik.entries()) await Sistem.ekle("siparisler", { ...s, durum: "yeni", olusturma: Date.now() - (4 - i) * 3 * 60000, hazir: i < 2 });
  }
  function akisDegistir() {
    if (akis) { clearInterval(akis); akis = null; return bildir(t("akisDurdu")); }
    const birTane = () => {
      if (yeniler().length >= 6) return; // gerçekte aynı anda en fazla 5-6 bekleyen olur
      const s = ORNEK_SIPARISLER[akisSira++ % ORNEK_SIPARISLER.length]; Sistem.ekle("siparisler", { ...s, durum: "yeni", olusturma: Date.now(), otoHazir: Date.now() + (60 + Math.random() * 120) * 1000 }); };
    birTane(); akis = setInterval(birTane, 45000); bildir(t("akisBasladi"));
  }

  // ---------- Başlat ----------
  iskelet();
  document.addEventListener("pointerdown", function ilk() { Uyanik.ac(); document.removeEventListener("pointerdown", ilk); });
  Sistem.dinle("bilgi", v => {
    bilgi = v || {}; DUKKAN.ad = bilgi.ad || ""; DUKKAN.adres = bilgi.adres || "";
    if (bilgi.lat != null && (bilgi.lat !== DUKKAN.lat || bilgi.lng !== DUKKAN.lng)) { DUKKAN.lat = bilgi.lat; DUKKAN.lng = bilgi.lng; planImza = ""; if (harita) harita.setCenter([DUKKAN.lng - 0.02, DUKKAN.lat]); }
    document.title = (bilgi.ad ? bilgi.ad + " · " : "") + "Kurye";
    ciz();
  });
  Sistem.dinle("ayarlar", v => { Object.assign(AYAR, AYAR_VARSAYILAN, v || {}); ciz(); });
  Sistem.dinle("soforler", v => { soforler = v || {}; ciz(); ekipPenceresi.yenile && ekipPenceresi.yenile(); });
  Sistem.dinle("dukkanlar", v => { dukkanlar = v || {}; });
  Sistem.dinle("durum", v => { durumlar = v || {}; ciz(); });
  Sistem.dinle("siparisler", v => {
    siparisler = v || {};
    const yeniGelen = gorulenler && Object.values(siparisler).some(s => s.durum === "yeni" && !gorulenler.has(s.id));
    gorulenler = new Set(Object.keys(siparisler));
    if (yeniGelen && sesAcik) bip(2);
    ciz();
  });
  Sistem.baglanti(v => { bagli = v; ciz(); });
  zamanlar.push(setTimeout(() => FisOku.isit(), 3000)); // yazı tanımayı arka planda hazırla: fotoğraf anında okunsun
  zamanlar.push(setInterval(ciz, 5000)); // tahmini konumlar ve "x dk önce" yazıları akıcı ilerlesin
  zamanlar.push(setInterval(() => { // test siparişleri mutfakta kendiliğinden "hazır" olur
    liste().filter(s => s.durum === "yeni" && !s.hazir && s.otoHazir && Date.now() > s.otoHazir).forEach(s => Sistem.guncelle("siparisler/" + s.id, { hazir: true, hazirTs: Date.now() }));
  }, 5000));

  return {
    kapat() { kapandi = true; zamanlar.forEach(clearInterval); if (akis) clearInterval(akis); try { harita && harita.remove(); } catch (e) {} ekipPenceresi.yenile = null; $$(".perde").forEach(p => p.remove()); },
    dilDegisti() { iskelet(); ciz(); },
  };
}
