// Kurye — uygulama: giriş ekranı ve hesaba göre yönlendirme
// Tek uygulama: dükkan hesabıyla girilince dükkan ekranı, şoför hesabıyla girilince şoför ekranı açılır.

const App = (() => {
  const kok = $("#app");
  let ekran = null, girisModu = "giris", sonKullanici, kuruluyor = false;

  function goster(k) {
    if (k && k.profilYok && kuruluyor) return; // restoran kurulurken bir anlığına profil yok görünür
    if (ekran && ekran.kapat) ekran.kapat();
    ekran = null;
    document.documentElement.style.removeProperty("--renk");
    if (!k) return girisEkrani();
    if (k.profilYok) return profilYokEkrani(k);
    if (k.rol === "dukkan") ekran = Dukkan(kok, k);
    else if (k.rol === "sofor") ekran = Sofor(kok, k);
  }

  // ---------- Giriş ----------
  const arkaPlan = `<svg class="arka" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="yol" d="M-20 620 C 180 560, 220 380, 420 400 S 700 560, 820 420 S 1020 160, 1240 200"/>
    <path class="yol b" d="M-20 180 C 160 240, 300 120, 460 220 S 640 420, 780 330 S 1000 520, 1240 470"/>
    <path class="yol c" d="M120 840 C 220 700, 380 720, 520 620 S 760 640, 900 760"/>
    <circle class="durak" cx="420" cy="400" r="7"/><circle class="durak" cx="820" cy="420" r="7"/><circle class="durak" cx="460" cy="220" r="7"/><circle class="durak" cx="780" cy="330" r="7"/><circle class="durak" cx="520" cy="620" r="7"/>
  </svg>`;

  function girisEkrani() {
    const demo = DEMO ? Sistem.demoHesaplar() : [];
    let govde;
    if (girisModu === "kur") {
      govde = `<h1>${t("restoranKur")}</h1><p class="ince" style="margin:0 0 16px">${t("restoranKurAciklama")}</p>
      <form class="yigin" id="kurForm">
        <label class="alan"><span>${t("restoranAdi")}</span><input id="rAd" required placeholder="The Central"></label>
        <label class="alan"><span>${t("restoranAdresi")}</span><input id="rAdres" required placeholder="Kerkstraat 34, 2290 Vorselaar"></label>
        <label class="alan"><span>${t("adiniz")}</span><input id="kAd" required autocomplete="name"></label>
        ${Sistem.kullanici() ? "" : `<label class="alan"><span>${t("eposta")}</span><input id="kEposta" type="email" required autocomplete="email"></label>
        <label class="alan"><span>${t("sifre")} <span class="ince">(${t("enAz6")})</span></span><input id="kSifre" type="password" required minlength="6" autocomplete="new-password"></label>`}
        <div class="hata" id="gMesaj" role="alert"></div>
        <button class="btn ana genis" type="submit">${t("restoranKurDugme")}</button>
        <button class="btn genis" type="button" data-mod="giris">${t("geri")}</button>
      </form>`;
    } else if (girisModu === "sifre") {
      govde = `<h1>${t("sifremiUnuttum")}</h1><p class="ince" style="margin:0 0 16px">${t("sifreSifirlaAciklama")}</p>
      <form class="yigin" id="sifreForm">
        <label class="alan"><span>${t("eposta")}</span><input id="sEposta" type="email" required autocomplete="email"></label>
        <div class="hata" id="gMesaj" role="alert"></div>
        <button class="btn ana genis" type="submit">${t("baglantiGonder")}</button>
        <button class="btn genis" type="button" data-mod="giris">${t("geri")}</button>
      </form>`;
    } else {
      govde = `<h1>${t("hosgeldin")}</h1><p class="ince" style="margin:0 0 18px">${t("girisAciklama")}</p>
      <form class="yigin" id="girisForm">
        <label class="alan"><span>${t("eposta")}</span><input id="gEposta" type="email" required autocomplete="username"></label>
        <label class="alan"><span>${t("sifre")}</span><input id="gSifre" type="password" required autocomplete="current-password"></label>
        <div class="hata" id="gMesaj" role="alert"></div>
        <button class="btn ana genis" type="submit">${t("girisYap")}</button>
        <div class="satir" style="justify-content:space-between"><button class="btn kucuk" type="button" data-mod="sifre" style="border:0;padding:0">${t("sifremiUnuttum")}</button><button class="btn kucuk" type="button" data-mod="kur" style="border:0;padding:0;color:var(--sari)">${t("yeniRestoran")}</button></div>
      </form>
      ${DEMO ? `<div class="ayrac">${t("demoModu")}</div>
        ${demo.length ? `<div class="ince" style="margin-bottom:6px">${t("demoHesapAciklama")}</div><div class="demo-hesaplar">${demo.map(h => `<button data-demo="${esc(h.eposta)}"><span class="av" style="background:${h.rol === "dukkan" ? "var(--sari)" : "var(--ink2)"}">${h.rol === "dukkan" ? "🏪" : harf(h.ad)}</span><span class="bos"><b>${esc(h.ad || h.eposta)}</b><br><span class="ince">${esc(h.eposta)} · ${t(h.rol === "dukkan" ? "rolDukkan" : "rolSofor")}</span></span></button>`).join("")}</div>`
        : `<button class="btn genis" id="demoKur">${t("demoKur")}</button>`}
        <a class="btn genis" href="test.html" style="margin-top:8px">🧪 ${t("testEkrani")}</a>` : ""}`;
    }
    kok.innerHTML = `<div class="giris">${arkaPlan}<div class="giris-kart">
      <div class="marka"><div class="logo">${LOGO}</div><div class="bos"><b>Kurye</b><span class="ince">${t("slogan")}</span></div>${dilDugmesi()}</div>
      ${govde}</div></div>`;

    const mesaj = (m, iyi) => { const el = $("#gMesaj"); if (el) { el.textContent = m || ""; el.className = iyi ? "uyari" : "hata"; } };
    $$("[data-mod]").forEach(b => b.onclick = () => { girisModu = b.dataset.mod; girisEkrani(); });
    const f = $("#girisForm");
    if (f) f.onsubmit = async e => {
      e.preventDefault(); const b = f.querySelector("[type=submit]"); b.disabled = true; mesaj("");
      try { await Sistem.girisYap($("#gEposta").value, $("#gSifre").value); }
      catch (err) { mesaj(hataMetni(err)); b.disabled = false; }
    };
    const sf = $("#sifreForm");
    if (sf) sf.onsubmit = async e => {
      e.preventDefault();
      try { await Sistem.sifreSifirla($("#sEposta").value); mesaj(DEMO ? t("demoEpostaYok") : t("sifreBaglantiGitti"), true); }
      catch (err) { mesaj(hataMetni(err)); }
    };
    const kf = $("#kurForm");
    if (kf) kf.onsubmit = async e => {
      e.preventDefault(); const b = kf.querySelector("[type=submit]"); b.disabled = true;
      try {
        mesaj(t("adresAraniyor"), true);
        const k = await adresBul($("#rAdres").value);
        kuruluyor = true;
        await Sistem.restoranKur({ ad: $("#kAd").value.trim(), eposta: ($("#kEposta") || {}).value, sifre: ($("#kSifre") || {}).value, restoranAd: $("#rAd").value.trim(), adres: $("#rAdres").value.trim(), lat: k.lat, lng: k.lng });
        kuruluyor = false; girisModu = "giris";
      } catch (err) {
        kuruluyor = false;
        if (Sistem.kullanici() && Sistem.kullanici().profilYok && !$("#kurForm")) return goster(Sistem.kullanici());
        mesaj(err.code ? hataMetni(err) : (err.message || t("hBilinmeyen"))); b.disabled = false;
      }
    };
    $$("[data-demo]").forEach(b => b.onclick = async () => { try { await Sistem.girisYap(b.dataset.demo, "123456"); } catch (err) { mesaj(hataMetni(err)); } });
    const dk = $("#demoKur"); if (dk) dk.onclick = async () => { await Sistem.demoKur(); girisEkrani(); };
  }

  function profilYokEkrani(k) {
    kok.innerHTML = `<div class="giris">${arkaPlan}<div class="giris-kart">
      <div class="marka"><div class="logo">${LOGO}</div><div class="bos"><b>Kurye</b><span class="ince">${esc(k.eposta || "")}</span></div>${dilDugmesi()}</div>
      <h1>${t("hesapBagliDegil")}</h1><p class="ince">${t("hesapBagliDegilAciklama")}</p>
      <div class="yigin" style="margin-top:14px"><button class="btn ana genis" id="kur">${t("buHesaplaKur")}</button><button class="btn genis" id="cikis">${t("cikis")}</button></div></div></div>`;
    $("#cikis").onclick = () => Sistem.cikisYap();
    $("#kur").onclick = () => { girisModu = "kur"; girisEkrani(); };
  }

  Sistem.girisDinle(k => { sonKullanici = k; goster(k); });
  return {
    dilDegisti() {
      document.documentElement.lang = DIL;
      if (ekran && ekran.dilDegisti) ekran.dilDegisti(); else goster(sonKullanici);
    },
  };
})();
