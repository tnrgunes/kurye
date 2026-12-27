// Kurye — ortak arayüz parçaları: bildirim, pencere, menü, logo, metin biçimleri

const $ = (s, k = document) => k.querySelector(s);
const $$ = (s, k = document) => [...k.querySelectorAll(s)];

const LOGO = `<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M5 19c3-7 6-1 9-7s5-5 7-6" fill="none" stroke="#0A0D12" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3.5 3"/><circle cx="5" cy="19" r="2.6" fill="#0A0D12"/><path d="M21 3.2a3.6 3.6 0 0 0-3.6 3.6c0 2.7 3.6 6 3.6 6s3.6-3.3 3.6-6A3.6 3.6 0 0 0 21 3.2z" fill="#0A0D12"/><circle cx="21" cy="6.8" r="1.3" fill="#FACC15"/></svg>`;

let _bildirimZaman = null;
function bildir(metin, sure = 2800) {
  const el = $("#bildirim"); el.textContent = metin; el.classList.add("acik");
  clearTimeout(_bildirimZaman); _bildirimZaman = setTimeout(() => el.classList.remove("acik"), sure);
}

// Pencere (modal). icerik: HTML metni. Geri dönen nesne: { el, kapat }
function pencere(baslik, icerik, { kapaninca } = {}) {
  const perde = document.createElement("div");
  perde.className = "perde";
  perde.innerHTML = `<div class="pencere" role="dialog" aria-modal="true" aria-label="${esc(baslik)}">
    <header><h2>${esc(baslik)}</h2><button class="ikonbtn" data-kapat aria-label="${esc(t("kapat"))}">✕</button></header>
    <div class="icerik">${icerik}</div></div>`;
  const kapat = () => { perde.remove(); document.removeEventListener("keydown", esc_); kapaninca && kapaninca(); };
  const esc_ = e => { if (e.key === "Escape") kapat(); };
  perde.addEventListener("click", e => { if (e.target === perde || e.target.closest("[data-kapat]")) kapat(); });
  document.addEventListener("keydown", esc_);
  document.body.appendChild(perde);
  const ilk = perde.querySelector("input,select,textarea"); if (ilk) setTimeout(() => ilk.focus(), 50);
  return { el: perde, kapat };
}

function onayla(metin) { return confirm(metin); }

// Açılır menü: dugme tıklanınca, ogeler: [{ metin, ikon, f } | "-"]
function menuAc(dugme, ogeler) {
  const eski = $(".menu"); if (eski) { eski.remove(); return; }
  const m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu");
  m.innerHTML = ogeler.map((o, i) => o === "-" ? "<hr>" : `<button role="menuitem" data-i="${i}">${o.ikon || ""}<span>${esc(o.metin)}</span></button>`).join("");
  dugme.parentElement.style.position = "relative";
  dugme.parentElement.appendChild(m);
  const kapat = e => { if (!m.contains(e.target) && e.target !== dugme) { m.remove(); document.removeEventListener("pointerdown", kapat); } };
  setTimeout(() => document.addEventListener("pointerdown", kapat), 0);
  m.onclick = e => { const b = e.target.closest("[data-i]"); if (!b) return; m.remove(); document.removeEventListener("pointerdown", kapat); ogeler[+b.dataset.i].f(); };
}

const dilDugmesi = () => `<div class="dil" role="group" aria-label="${esc(t("dil"))}">${DILLER.map(d => `<button data-dil="${d}" aria-pressed="${d === DIL}">${d.toUpperCase()}</button>`).join("")}</div>`;
document.addEventListener("click", e => { const b = e.target.closest("[data-dil]"); if (b) { dilAyarla(b.dataset.dil); App.dilDegisti(); } });

const odemeMetni = s => s.odeme === "nakit" ? `${t("nakit")}${s.tutar ? " €" + esc(s.tutar) : ""}` : t("odendi");
const kaynakMetni = k => t("k_" + (k || "diger"));
const harf = ad => esc(String(ad || "?").trim()[0] || "?").toUpperCase();

function isaretEl(metin, renk, ek) {
  const el = document.createElement("div");
  el.className = "isaret" + (ek ? " " + ek : "");
  if (renk) el.style.background = renk;
  el.textContent = metin;
  return el;
}

// Geçici şifre üret (karışmayan harf ve rakamlar)
function sifreUret() { const k = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 8; i++) s += k[Math.floor(Math.random() * k.length)]; return s; }

// Ekran açık kalsın (tablet ve şoför telefonu)
const Uyanik = (() => {
  let kilit = null, iste = false;
  async function al() { try { if (iste && "wakeLock" in navigator && !kilit) { kilit = await navigator.wakeLock.request("screen"); kilit.addEventListener("release", () => kilit = null); } } catch (e) {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") al(); });
  return { ac() { iste = true; al(); }, kapat() { iste = false; try { kilit && kilit.release(); } catch (e) {} kilit = null; } };
})();
