// Kurye — ŞOFÖR ekranı (telefon): rota, navigasyon, teslim, canlı konum

function Sofor(kok, ben) {
  const uid = ben.uid;
  let profil = null, durum = {}, siparisler = {}, bilgi = {}, kapandi = false, kapatildi = false;
  let izleId = null, sonYazma = { ts: 0, lat: 0, lng: 0 }, sonKonum = null, konumHata = false, mesaj = "", bagli = true;
  let arkaPlanTs = null;
  let sim = null, harita = null, haritaIsaretleri = [], sonImza = "", sonTeslim = null, acikIdler = null, ilkDurum = true;
  const son = {}, zamanlar = [];
  let haritaYuklendi = false, rotaCizgi = null;

  const rota = () => Object.values(siparisler || {}).filter(s => s.sofor === uid && s.durum !== "yeni").sort((a, b) => a.sira - b.sira);
  // Bu turun durakları: açık olanlar + son 3 saatte teslim edilenler (aynı tura ait)
  const tur = () => { const r = rota(), acik = r.filter(s => s.durum === "atandi"); const bas = acik.length ? Math.min(...acik.map(s => s.atanma || 0)) : (durum.cikis || 0); return r.filter(s => (s.atanma || 0) >= bas && (s.durum === "atandi" || Date.now() - (s.teslimTs || 0) < 3 * 3600000)); };
  const renk = () => (profil && profil.renk) || "#FACC15";
  const ipucuGoster = () => { try { return !localStorage.getItem("kurye-carplay-ipucu"); } catch (e) { return true; } };

  // ---------- Konum ----------
  async function konumYaz(p, kaynak) {
    sonKonum = { ...p, alindi: Date.now() };
    const simdi = Date.now();
    const kayda = kaynak !== "canli" || simdi - sonYazma.ts > 30000 || (simdi - sonYazma.ts > 5000 && mesafeM(sonYazma, p) > 15);
    if (!kayda || kapatildi) return;
    sonYazma = { ts: simdi, lat: p.lat, lng: p.lng };
    const ek = {};
    // Rotası bitmiş şoför dükkana 150 m yaklaşınca kendiliğinden "dükkanda" sayılır
    if (durum.dukkanda === false && !rota().some(s => s.durum === "atandi") && mesafeM(p, DUKKAN) < 150) ek.dukkanda = true;
    try { await Sistem.guncelle("durum/" + uid, { lat: p.lat, lng: p.lng, dogruluk: p.dogruluk || null, ts: simdi, kaynak, aktif: true, ...ek }); } catch (e) {}
  }
  function izlemeyiBaslat() {
    if (izleId != null || !navigator.geolocation || sim) return;
    izleId = navigator.geolocation.watchPosition(
      pos => { if (konumHata) mesaj = ""; konumHata = false; konumYaz({ lat: pos.coords.latitude, lng: pos.coords.longitude, dogruluk: Math.round(pos.coords.accuracy) }, "canli"); ciz(); },
      err => { konumHata = true; mesaj = err.code === 1 ? t("konumIzinYok") : t("konumAlinamadi"); ciz(); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }
  function izlemeyiDurdur() { if (izleId != null) { navigator.geolocation.clearWatch(izleId); izleId = null; } }
  function tekKonum() {
    return new Promise(res => {
      if (sim || !navigator.geolocation) return res(sonKonum);
      navigator.geolocation.getCurrentPosition(pos => res({ lat: pos.coords.latitude, lng: pos.coords.longitude, dogruluk: Math.round(pos.coords.accuracy) }), () => res(sonKonum), { enableHighAccuracy: true, timeout: 4000, maximumAge: 15000 });
    });
  }
  // Canlı konum son 20 saniyede geldiyse hemen onu kullan (kapıda bekletmesin)
  const tazeKonum = () => (sonKonum && Date.now() - sonKonum.alindi < 20000) ? Promise.resolve(sonKonum) : tekKonum();
  const gorunurluk = async () => {
    if (!durum.aktif || kapatildi) return;
    const yolda = rota().some(s => s.durum === "atandi") || durum.dukkanda === false;
    if (document.visibilityState === "visible") {
      // Uygulama yolda uzun süre arka planda kaldıysa şoföre hatırlat (o sırada konum gitmedi)
      if (arkaPlanTs && Date.now() - arkaPlanTs > 60000) { mesaj = t("arkaPlanUyari", { dk: Math.round((Date.now() - arkaPlanTs) / 60000) }); }
      arkaPlanTs = null;
      Uyanik.ac(); const p = await tekKonum(); if (p) konumYaz(p, "acilis"); izlemeyiBaslat(); ciz();
    } else { if (yolda) arkaPlanTs = Date.now(); izlemeyiDurdur(); }
  };
  document.addEventListener("visibilitychange", gorunurluk);

  // ---------- Simülasyon (test için) ----------
  function simulasyon() {
    if (sim) { clearInterval(sim); sim = null; izlemeyiBaslat(); return ciz(); }
    izlemeyiDurdur();
    let p = sonKonum || { lat: DUKKAN.lat, lng: DUKKAN.lng }, yol = [], yolHedef = "", istendi = false;
    sim = setInterval(() => {
      const acik = rota().filter(s => s.durum === "atandi"), hedef = acik[0] || DUKKAN, hk = hedef.lat + "," + hedef.lng;
      if (hk !== yolHedef && !istendi) { istendi = true; yolCizgisi([p, hedef]).then(c => { yol = c.map(([lng, lat]) => ({ lat, lng })); yolHedef = hk; istendi = false; }); }
      let kalan = 180;
      while (kalan > 0 && yol.length) {
        const m = mesafeM(p, yol[0]);
        if (m <= kalan) { kalan -= m; p = yol.shift(); } else { const k = kalan / m; p = { lat: p.lat + (yol[0].lat - p.lat) * k, lng: p.lng + (yol[0].lng - p.lng) * k }; kalan = 0; }
      }
      sonYazma.ts = 0; konumYaz(p, "simulasyon"); ciz();
    }, 1500);
    ciz();
  }

  // ---------- Eylemler ----------
  async function vardiya(ac) {
    if (ac) sesiAc(); // iPhone'da ses ancak bir dokunuştan sonra açılabilir
    await Sistem.guncelle("durum/" + uid, ac ? { aktif: true, dukkanda: true, ts: Date.now() } : { aktif: false, ts: Date.now() });
    if (ac) { Uyanik.ac(); const p = await tekKonum(); if (p) await konumYaz(p, "acilis"); izlemeyiBaslat(); }
    else { izlemeyiDurdur(); if (sim) { clearInterval(sim); sim = null; } Uyanik.kapat(); }
  }
  async function teslimEt(id) {
    const s = siparisler[id]; if (!s) return;
    const p = await tazeKonum(), uzak = p ? Math.round(mesafeM(p, s)) : null;
    try {
      await Sistem.guncelle("siparisler/" + id, { durum: "teslim", teslimTs: Date.now(), teslimKonum: p ? { lat: p.lat, lng: p.lng } : null, teslimUzaklik: uzak });
    } catch (e) { mesaj = hataMetni(e); return ciz(); }
    if (p) { sonYazma.ts = 0; konumYaz(p, "buton"); }
    mesaj = uzak != null && uzak > AYAR.uzakTeslimM ? t("uzakUyari", { m: uzak }) : "";
    sonTeslim = { id, ts: Date.now(), adres: s.adres };
    setTimeout(() => { if (sonTeslim && Date.now() - sonTeslim.ts >= 15000) { sonTeslim = null; ciz(); } }, 15100);
    ciz();
  }
  async function teslimGeriAl() {
    if (!sonTeslim) return;
    const id = sonTeslim.id; sonTeslim = null; mesaj = "";
    await Sistem.guncelle("siparisler/" + id, { durum: "atandi", teslimTs: null, teslimKonum: null, teslimUzaklik: null });
  }
  async function dondum() { await Sistem.guncelle("durum/" + uid, { dukkanda: true, ts: Date.now() }); }

  function sifrePenceresi() {
    const p = pencere(t("sifreDegistir"), `<form class="yigin" id="pForm">
      <label class="alan"><span>${t("eskiSifre")}</span><input id="pEski" type="password" required autocomplete="current-password"></label>
      <label class="alan"><span>${t("yeniSifre")} <span class="ince">(${t("enAz6")})</span></span><input id="pYeni" type="password" required minlength="6" autocomplete="new-password"></label>
      <div class="hata" id="pMesaj" role="alert"></div><button class="btn ana genis" type="submit">${t("kaydet")}</button></form>`);
    $("#pForm", p.el).onsubmit = async e => {
      e.preventDefault();
      try { await Sistem.sifreDegistir($("#pEski", p.el).value, $("#pYeni", p.el).value); p.kapat(); bildir(t("sifreDegisti")); }
      catch (err) { $("#pMesaj", p.el).textContent = hataMetni(err); }
    };
  }

  // ---------- Ekran ----------
  function iskelet() {
    kok.innerHTML = `<div class="sofor">
      <header class="sofor-ust"><span class="av buyuk" id="sAv"></span><div class="bos"><b id="sAd"></b><span class="ince" id="sAlt"></span></div><span id="sCip"></span>
        <div><button class="ikonbtn" id="menuBtn" aria-label="${esc(t("menu"))}">☰</button></div></header>
      <div id="sGovde" class="yigin"></div>
      <div id="soforHarita" hidden></div>
      <div id="sAltlik"></div>
    </div>`;
    Object.keys(son).forEach(k => delete son[k]);
    if (harita) { try { harita.remove(); } catch (e) {} harita = null; sonImza = ""; haritaIsaretleri = []; haritaYuklendi = false; rotaCizgi = null; }
    $("#menuBtn").onclick = e => menuAc(e.currentTarget, [
      { ikon: "🔑", metin: t("sifreDegistir"), f: sifrePenceresi },
      { ikon: "🌐", metin: DIL === "tr" ? "Nederlands" : "Türkçe", f: () => { dilAyarla(DIL === "tr" ? "nl" : "tr"); App.dilDegisti(); } },
      "-",
      { ikon: "↩︎", metin: t("cikis") + " · " + (ben.eposta || ""), f: async () => { if (durum.aktif) await vardiya(false).catch(() => {}); Sistem.cikisYap(); } },
    ]);
  }
  const yaz = (id, html) => { if (son[id] !== html) { const el = document.getElementById(id); if (el) { el.innerHTML = html; son[id] = html; return true; } } return false; };

  function ciz() {
    if (kapandi || !$(".sofor")) return;
    if (kapatildi) {
      kok.innerHTML = `<div class="sofor"><div class="kahraman" style="margin-top:20vh"><div class="daire">🔒</div><h2>${t("hesapKapatildi")}</h2><p class="ince">${t("hesapKapatildiAciklama")}</p><button class="btn genis" id="cikis">${t("cikis")}</button></div></div>`;
      $("#cikis").onclick = () => Sistem.cikisYap(); return;
    }
    if (!profil) return;
    document.documentElement.style.setProperty("--renk", renk());
    const r = tur(), acik = r.filter(s => s.durum === "atandi"), simdi = acik[0], teslim = r.length - acik.length;
    $("#sAv").textContent = harf(profil.ad); $("#sAd").textContent = profil.ad;
    $("#sAlt").textContent = (bilgi.ad || "") + (r.length ? " · " + t("teslimSayac", { a: teslim, b: r.length }) : "");
    yaz("sCip", !bagli ? `<span class="cip kirmizi">${t("internetYok")}</span>`
      : !durum.aktif ? `<span class="cip">${t("vardiyaKapali")}</span>`
      : sim ? `<span class="cip turuncu">${t("simulasyon")}</span>`
      : izleId != null && !konumHata ? `<span class="cip yesil"><i class="nokta nabiz"></i>${t("canli")}</span>` : `<span class="cip turuncu">${t("konumBekleniyor")}</span>`);

    let govde;
    const ust = (mesaj ? `<div class="mesaj" role="status">${esc(mesaj)}</div>` : "")
      + (sonTeslim ? `<div class="geri-al">✓ ${t("teslimEdildiAdres", { adres: esc(sonTeslim.adres) })}<button id="geriAl">${t("geriAl")}</button></div>` : "");
    if (!durum.aktif) {
      govde = `<div class="kahraman"><div class="daire">🌙</div><h2>${t("vardiyanKapali")}</h2><p class="ince" style="margin:0">${t("vardiyaAciklama")}</p><button class="btn renkli dev genis" id="basla">${t("vardiyayaBasla")}</button></div>`;
    } else if (simdi) {
      const nakit = simdi.odeme === "nakit", idx = r.indexOf(simdi);
      govde = `<section class="simdi" aria-label="${esc(t("simdikiDurak"))}">
        <div class="ilerleme-noktalari" aria-hidden="true">${r.map((s, i) => `<i class="${s.durum === "teslim" ? "ok" : i === idx ? "su" : ""}"></i>`).join("")}</div>
        <div class="ust-satir"><span class="etiket">${t("durakXY", { a: idx + 1, b: r.length })}</span><span class="ince sayi" id="kalan"></span></div>
        <div><div class="adr">${esc(simdi.adres)}</div><div class="ince" style="margin-top:4px">${kaynakMetni(simdi.kaynak)}</div></div>
        ${simdi.musteri ? `<div style="font-weight:700;font-size:17px">🔔 ${esc(simdi.musteri)}</div>` : ""}
        ${simdi.not ? `<div class="not">✎ ${esc(simdi.not)}</div>` : ""}
        <div class="odeme" style="color:${nakit ? "#FDBA74" : "#86EFAC"}">${nakit ? "💶 " : "✓ "}${odemeMetni(simdi)}</div>
        <div class="ikili"><a class="btn" href="${googleMapsLink(simdi)}" target="_blank" rel="noopener">Google Maps</a><a class="btn" href="${wazeLink(simdi)}" target="_blank" rel="noopener">Waze</a></div>
        ${ipucuGoster() ? `<div class="ipucu"><span>🚗</span><span class="bos">${t("carplayIpucu")}</span><button id="ipucuKapat">${t("anladim")}</button></div>` : ""}
        ${simdi.tel ? `<a class="btn" href="${telLink(simdi.tel)}">📞 ${t("musteriyiAra")} · ${esc(simdi.tel)}</a>` : ""}
        <button class="btn renkli dev" data-teslim="${esc(simdi.id)}">${t("teslimEdildi")}</button>
      </section>
      <section class="rota" aria-label="${esc(t("rota"))}">${r.map((s, i) => `<div class="d ${s.durum === "teslim" ? "bitti" : s === simdi ? "su" : ""}"><span class="no">${s.durum === "teslim" ? "✓" : i + 1}</span><div><div style="font-weight:600">${esc(s.adres)}</div><div class="ince">${s.durum === "teslim" ? t("teslimSaat", { s: saat(s.teslimTs) }) : odemeMetni(s)}</div></div></div>`).join("")}</section>`;
    } else if (durum.dukkanda !== false) {
      govde = `<div class="kahraman"><div class="daire nabiz">🏪</div><h2>${t("dukkandasin")}</h2><p class="ince" style="margin:0">${t("dukkandasinAciklama")}</p></div>`;
    } else {
      govde = `<div class="kahraman"><div class="daire">↩</div><h2>${t("rotaBitti")}</h2><p class="ince" style="margin:0">${t("rotaBittiAciklama")}</p><button class="btn renkli dev genis" id="dondum">${t("dukkanaDondum")}</button></div>`;
    }
    if (yaz("sGovde", ust + govde)) {
      const on = (id, f) => { const e = document.getElementById(id); if (e) e.onclick = f; };
      on("ipucuKapat", () => { try { localStorage.setItem("kurye-carplay-ipucu", "1"); } catch (e) {} delete son.sGovde; ciz(); });
      on("basla", () => vardiya(true)); on("dondum", dondum); on("geriAl", teslimGeriAl);
      $$("[data-teslim]").forEach(b => b.onclick = () => { b.disabled = true; teslimEt(b.dataset.teslim); });
    }
    const k = document.getElementById("kalan");
    if (k) k.textContent = simdi && sonKonum ? `${km(yolM(sonKonum, simdi))} · ~${dakika(yolM(sonKonum, simdi))} ${t("dk")}` : "";
    if (yaz("sAltlik", durum.aktif ? `<div class="ikili"><button class="btn" id="simBtn">${sim ? t("simDurdur") : t("simBasla")}</button><button class="btn" id="bitir">${t("vardiyayiBitir")}</button></div>` : "")) {
      const s = $("#simBtn"); if (s) s.onclick = simulasyon;
      const b = $("#bitir"); if (b) b.onclick = () => vardiya(false);
    }
    haritaCiz(acik);
  }

  function haritaCiz(acik) {
    const kutu = $("#soforHarita"); if (!kutu) return;
    kutu.hidden = !durum.aktif;
    if (!durum.aktif || !window.maplibregl) return;
    try {
      if (!harita) {
        harita = new maplibregl.Map({ container: kutu, style: HARITA_STIL, center: [DUKKAN.lng, DUKKAN.lat], zoom: 13, attributionControl: { compact: true } });
        harita._dukkan = new maplibregl.Marker({ element: isaretEl("🏪", null, "dukkan") }).setLngLat([DUKKAN.lng, DUKKAN.lat]).addTo(harita);
        harita.on("load", () => {
          harita.addSource("rota", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          harita.addLayer({ id: "rota-golge", type: "line", source: "rota", paint: { "line-color": "#000", "line-width": 8, "line-opacity": 0.4 } });
          harita.addLayer({ id: "rota", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": renk(), "line-width": 4.5 } });
          haritaYuklendi = true; ciz();
        });
      }
      harita._dukkan.setLngLat([DUKKAN.lng, DUKKAN.lat]);
      harita.resize();
      haritaIsaretleri.forEach(m => m.remove()); haritaIsaretleri = [];
      const r = tur();
      acik.forEach(s => haritaIsaretleri.push(new maplibregl.Marker({ element: isaretEl(String(r.indexOf(s) + 1), renk()) }).setLngLat([s.lng, s.lat]).addTo(harita)));
      // Kalan rota, gerçek yollar üzerinde: son teslim edilen duraktan (ya da dükkandan) sıradaki duraklara
      if (haritaYuklendi) {
        let coords = [];
        if (acik.length) {
          const biten = r.filter(s => s.durum === "teslim"), bas = biten.length ? biten[biten.length - 1] : DUKKAN;
          const noktalar = [bas, ...acik], key = noktalar.map(p => p.lat + "," + p.lng).join(";");
          if (!rotaCizgi || rotaCizgi.key !== key) {
            rotaCizgi = { key, coords: noktalar.map(p => [p.lng, p.lat]) };
            yolCizgisi(noktalar).then(c => { if (rotaCizgi && rotaCizgi.key === key) { rotaCizgi.coords = c; ciz(); } });
          }
          coords = rotaCizgi.coords;
        }
        harita.getSource("rota").setData({ type: "FeatureCollection", features: coords.length ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] : [] });
        harita.setPaintProperty("rota", "line-color", renk());
      }
      if (sonKonum) haritaIsaretleri.push(new maplibregl.Marker({ element: isaretEl(t("sen"), "#FFFFFF", "buyuk") }).setLngLat([sonKonum.lng, sonKonum.lat]).addTo(harita));
      const imza = acik.map(s => s.id).join(",");
      if (imza !== sonImza) {
        sonImza = imza;
        const noktalar = [sonKonum || DUKKAN, ...acik];
        if (noktalar.length > 1) { const b = new maplibregl.LngLatBounds(); noktalar.forEach(p => b.extend([p.lng, p.lat])); harita.fitBounds(b, { padding: 34, duration: 0 }); }
      }
    } catch (e) {}
  }

  // ---------- Başlat ----------
  iskelet();
  const kapali = () => { kapatildi = true; izlemeyiDurdur(); if (sim) { clearInterval(sim); sim = null; } ciz(); };
  Sistem.dinle("bilgi", v => { bilgi = v || {}; if (bilgi.lat != null) { DUKKAN.lat = bilgi.lat; DUKKAN.lng = bilgi.lng; } ciz(); }, kapali);
  Sistem.dinle("ayarlar", v => { Object.assign(AYAR, AYAR_VARSAYILAN, v || {}); });
  Sistem.dinle("soforler/" + uid, v => { profil = v; if (!v || v.aktif !== true) return kapali(); ciz(); }, kapali);
  Sistem.dinle("durum/" + uid, v => {
    durum = v || {};
    // Sayfa yeniden açıldığında vardiya hâlâ açıksa konumu kendiliğinden başlat
    if (ilkDurum && durum.aktif) { ilkDurum = false; Uyanik.ac(); izlemeyiBaslat(); }
    ilkDurum = false; ciz();
  }, kapali);
  Sistem.dinleSorgu("siparisler", "sofor", uid, v => {
    siparisler = v || {};
    // Dükkan yeni rota gönderdiyse: titreşim + ses + mesaj
    const ids = new Set(rota().filter(s => s.durum === "atandi").map(s => s.id));
    const yeni = acikIdler ? [...ids].filter(x => !acikIdler.has(x)).length : 0;
    acikIdler = ids;
    if (yeni) { mesaj = t("yeniRota", { n: yeni }); try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) {} bip(3); }
    ciz();
  }, kapali);
  Sistem.baglanti(v => { bagli = v; ciz(); });
  document.addEventListener("pointerdown", function ilk() { sesiAc(); document.removeEventListener("pointerdown", ilk); });
  zamanlar.push(setInterval(ciz, 20000));

  return {
    kapat() { kapandi = true; izlemeyiDurdur(); if (sim) clearInterval(sim); zamanlar.forEach(clearInterval); document.removeEventListener("visibilitychange", gorunurluk); try { harita && harita.remove(); } catch (e) {} $$(".perde").forEach(p => p.remove()); },
    dilDegisti() { iskelet(); ciz(); },
  };
}
