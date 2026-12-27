// Kurye — hesap ve veri katmanı.
// Firebase (gerçek kullanım) ya da DEMO (her şey bu tarayıcıda) — ikisi de aynı API'yi sunar:
//
//   Sistem.girisDinle(cb)            giriş durumu değişince cb(kullanici | null)
//   Sistem.girisYap(eposta, sifre)   Sistem.cikisYap()   Sistem.sifreSifirla(eposta)
//   Sistem.sifreDegistir(eski, yeni)
//   Sistem.restoranKur({...})        yeni restoran + ilk dükkan hesabı
//   Sistem.hesapAc({...})            dükkan, yeni şoför (veya dükkan) hesabı açar
//   Sistem.dinle / dinleSorgu / yaz / guncelle / ekle / sil   → yollar restoranın içindedir
//
// Veri yapısı (Firebase Realtime Database):
//   kullanicilar/{uid}                 { restoran, rol: "dukkan" | "sofor", ad, eposta }
//   restoranlar/{rid}/bilgi            { ad, adres, lat, lng, olusturan }
//   restoranlar/{rid}/ayarlar          { maxSiparis, soforMaliyetDk, hedefDk }
//   restoranlar/{rid}/soforler/{uid}   { ad, renk, eposta, aktif }
//   restoranlar/{rid}/dukkanlar/{uid}  { ad, eposta }
//   restoranlar/{rid}/durum/{uid}      şoförün canlı durumu ve konumu
//   restoranlar/{rid}/siparisler/{id}  siparişler       restoranlar/{rid}/arsiv/{gün}/{id}
// Kim neyi görebilir: database.rules.json

const DEMO = !FIREBASE_CONFIG.apiKey;

class SistemHatasi extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

const Sistem = (() => {
  let kullanici = null, girisCb = null;
  const kapatilacak = [];
  const kok = y => "restoranlar/" + kullanici.restoran + (y ? "/" + y : "");
  const temizle = () => { while (kapatilacak.length) { try { kapatilacak.pop()(); } catch (e) {} } };
  const restoranId = ad => (ad.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "").slice(0, 20) || "restoran") + "-" + Math.random().toString(36).slice(2, 6);
  const eposta = e => String(e || "").trim().toLowerCase();

  let api;
  if (!DEMO) {
    // ---------------- FIREBASE ----------------
    firebase.initializeApp(FIREBASE_CONFIG);
    const auth = firebase.auth(), db = firebase.database();
    const emu = FIREBASE_CONFIG.emulator; // sadece yerel test için
    if (emu) { auth.useEmulator(`http://${emu.host}:${emu.authPort}`); db.useEmulator(emu.host, emu.dbPort); }
    async function profilYukle(u) {
      if (!u) { kullanici = null; return girisCb && girisCb(null); }
      try {
        const p = (await db.ref("kullanicilar/" + u.uid).get()).val();
        kullanici = p ? { uid: u.uid, eposta: u.email, ...p } : { uid: u.uid, eposta: u.email, profilYok: true };
      } catch (e) { kullanici = { uid: u.uid, eposta: u.email, profilYok: true }; }
      girisCb && girisCb(kullanici);
    }
    api = {
      girisDinle(cb) { girisCb = cb; auth.onAuthStateChanged(profilYukle); },
      girisYap: (e, s) => auth.signInWithEmailAndPassword(eposta(e), s),
      cikisYap() { temizle(); return auth.signOut(); },
      sifreSifirla: e => auth.sendPasswordResetEmail(eposta(e)),
      async sifreDegistir(eski, yeni) {
        const u = auth.currentUser;
        await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, eski));
        await u.updatePassword(yeni);
      },
      async restoranKur({ ad, eposta: e, sifre, restoranAd, adres, lat, lng }) {
        const u = auth.currentUser || (await auth.createUserWithEmailAndPassword(eposta(e), sifre)).user;
        const rid = restoranId(restoranAd);
        await db.ref().update({
          ["kullanicilar/" + u.uid]: { restoran: rid, rol: "dukkan", ad, eposta: u.email },
          ["restoranlar/" + rid + "/bilgi"]: { ad: restoranAd, adres, lat, lng, olusturan: u.uid, olusturma: Date.now() },
          ["restoranlar/" + rid + "/dukkanlar/" + u.uid]: { ad, eposta: u.email, olusturma: Date.now() },
        });
        await profilYukle(u);
      },
      // Yeni hesap ikinci (görünmez) bir Firebase bağlantısında açılır; dükkanın kendi oturumu kapanmaz.
      async hesapAc({ ad, eposta: e, sifre, rol, renk }) {
        const ikinci = firebase.apps.find(a => a.name === "kayit") || firebase.initializeApp(FIREBASE_CONFIG, "kayit");
        const a2 = ikinci.auth();
        if (emu && !a2.__emu) { a2.useEmulator(`http://${emu.host}:${emu.authPort}`); a2.__emu = true; }
        await a2.setPersistence(firebase.auth.Auth.Persistence.NONE);
        const { user } = await a2.createUserWithEmailAndPassword(eposta(e), sifre);
        await a2.signOut();
        const g = { ["kullanicilar/" + user.uid]: { restoran: kullanici.restoran, rol, ad, eposta: user.email } };
        if (rol === "sofor") g[kok("soforler/" + user.uid)] = { ad, renk, eposta: user.email, aktif: true, olusturma: Date.now() };
        else g[kok("dukkanlar/" + user.uid)] = { ad, eposta: user.email, olusturma: Date.now() };
        await db.ref().update(g);
        return user.uid;
      },
      dinle(yol, cb, hataCb) {
        const r = db.ref(kok(yol)), f = s => cb(s.val());
        r.on("value", f, e => { console.warn(yol, e.message); hataCb && hataCb(e); });
        kapatilacak.push(() => r.off("value", f));
      },
      dinleSorgu(yol, alan, deger, cb, hataCb) {
        const q = db.ref(kok(yol)).orderByChild(alan).equalTo(deger), f = s => cb(s.val());
        q.on("value", f, e => { console.warn(yol, e.message); hataCb && hataCb(e); });
        kapatilacak.push(() => q.off("value", f));
      },
      oku: yol => db.ref(kok(yol)).get().then(s => s.val()),
      yaz: (yol, d) => db.ref(kok(yol)).set(d),
      guncelle: (yol, d) => db.ref(kok(yol)).update(d),
      ekle(yol, d) { const r = db.ref(kok(yol)).push(); d.id = r.key; return r.set(d).then(() => r.key); },
      sil: yol => db.ref(kok(yol)).remove(),
      baglanti(cb) { const r = db.ref(".info/connected"), f = s => cb(!!s.val()); r.on("value", f); kapatilacak.push(() => r.off("value", f)); },
    };
  } else {
    // ---------------- DEMO (tarayıcıda) ----------------
    // Bütün "veritabanı" localStorage'da. Sekmeler arası BroadcastChannel ile senkron.
    // Oturum sekmeye özel (sessionStorage): bir sekmede dükkan, diğerinde şoför açık olabilir.
    const ANAHTAR = "kurye-demo-v6";
    let durum = {};
    const oku = () => { try { durum = JSON.parse(localStorage.getItem(ANAHTAR)) || {}; } catch (e) { durum = {}; } };
    oku();
    const kanal = ("BroadcastChannel" in window) ? new BroadcastChannel(ANAHTAR) : null;
    let dinleyiciler = [];
    const parca = y => y.split("/").filter(Boolean);
    const al = y => parca(y).reduce((o, k) => (o == null ? undefined : o[k]), durum);
    const kopya = v => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
    function ata(y, deger) {
      const p = parca(y); let o = durum;
      for (let i = 0; i < p.length - 1; i++) { if (typeof o[p[i]] !== "object" || o[p[i]] === null) o[p[i]] = {}; o = o[p[i]]; }
      if (deger === null || deger === undefined) delete o[p[p.length - 1]]; else o[p[p.length - 1]] = kopya(deger);
    }
    function bildir() { dinleyiciler.forEach(d => d.f()); }
    function kaydet() { try { localStorage.setItem(ANAHTAR, JSON.stringify(durum)); } catch (e) {} if (kanal) kanal.postMessage(1); bildir(); }
    const disaridan = () => { oku(); bildir(); };
    if (kanal) kanal.onmessage = disaridan;
    addEventListener("storage", e => { if (e.key === ANAHTAR) disaridan(); });
    const gecikme = () => new Promise(r => setTimeout(r, 120));
    const hesapAnahtar = e => eposta(e).replace(/[.#$\[\]\/]/g, "_");
    // Test ekranı (test.html) her pencereye ?oturum=e-posta verir: o pencere o hesapla açılır.
    // Oturum o zaman bellekte tutulur (yan yana iki pencere aynı tarayıcıda farklı hesaplarla çalışabilsin).
    const urlOturum = new URLSearchParams(location.search).get("oturum");
    let bellekOturum = null;
    const oturumAl = () => { if (urlOturum) return bellekOturum; try { return sessionStorage.getItem("kurye-demo-oturum"); } catch (e) { return null; } };
    const oturumYaz = uid => { if (urlOturum) { bellekOturum = uid; return; } try { uid ? sessionStorage.setItem("kurye-demo-oturum", uid) : sessionStorage.removeItem("kurye-demo-oturum"); } catch (e) {} };
    function profilBildir() {
      const uid = oturumAl();
      if (!uid) { kullanici = null; return girisCb && girisCb(null); }
      const p = al("kullanicilar/" + uid), h = Object.values(al("_demo/hesaplar") || {}).find(x => x.uid === uid);
      if (!h) { oturumYaz(null); kullanici = null; return girisCb && girisCb(null); }
      kullanici = p ? { uid, eposta: h.eposta, ...kopya(p) } : { uid, eposta: h.eposta, profilYok: true };
      girisCb && girisCb(kullanici);
    }
    function hesapOlustur(e, sifre) {
      e = eposta(e);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new SistemHatasi("auth/invalid-email");
      if (!sifre || sifre.length < 6) throw new SistemHatasi("auth/weak-password");
      if (al("_demo/hesaplar/" + hesapAnahtar(e))) throw new SistemHatasi("auth/email-already-in-use");
      const uid = "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      ata("_demo/hesaplar/" + hesapAnahtar(e), { uid, eposta: e, sifre });
      return uid;
    }
    // Demo için koşullu kontrol: kapatılmış şoför giremez (Firebase'de bunu güvenlik kuralları yapar)
    const soforKapali = () => kullanici && kullanici.rol === "sofor" && (al(kok("soforler/" + kullanici.uid)) || {}).aktif !== true;
    api = {
      girisDinle(cb) {
        girisCb = cb;
        setTimeout(async () => {
          if (urlOturum && !bellekOturum) { // test ekranı: örnek restoranı kur ve istenen hesapla gir
            await api.demoKur(); oku();
            const h = al("_demo/hesaplar/" + hesapAnahtar(urlOturum)); if (h) bellekOturum = h.uid;
          }
          profilBildir();
        }, 0);
      },
      async girisYap(e, s) {
        await gecikme(); oku();
        const h = al("_demo/hesaplar/" + hesapAnahtar(e));
        if (!h || h.sifre !== s) throw new SistemHatasi("auth/invalid-credential");
        oturumYaz(h.uid); profilBildir();
      },
      async cikisYap() { temizle(); oturumYaz(null); profilBildir(); },
      async sifreSifirla() { await gecikme(); },
      async sifreDegistir(eski, yeni) {
        await gecikme();
        const k = hesapAnahtar(kullanici.eposta), h = al("_demo/hesaplar/" + k);
        if (!h || h.sifre !== eski) throw new SistemHatasi("auth/invalid-credential");
        if (!yeni || yeni.length < 6) throw new SistemHatasi("auth/weak-password");
        ata("_demo/hesaplar/" + k + "/sifre", yeni); kaydet();
      },
      async restoranKur({ ad, eposta: e, sifre, restoranAd, adres, lat, lng }) {
        await gecikme(); oku();
        const uid = oturumAl() || hesapOlustur(e, sifre), rid = restoranId(restoranAd);
        const ep = eposta(e) || kullanici.eposta;
        ata("kullanicilar/" + uid, { restoran: rid, rol: "dukkan", ad, eposta: ep });
        ata("restoranlar/" + rid + "/bilgi", { ad: restoranAd, adres, lat, lng, olusturan: uid, olusturma: Date.now() });
        ata("restoranlar/" + rid + "/dukkanlar/" + uid, { ad, eposta: ep, olusturma: Date.now() });
        kaydet(); oturumYaz(uid); profilBildir();
      },
      async hesapAc({ ad, eposta: e, sifre, rol, renk }) {
        await gecikme(); oku();
        const uid = hesapOlustur(e, sifre);
        ata("kullanicilar/" + uid, { restoran: kullanici.restoran, rol, ad, eposta: eposta(e) });
        if (rol === "sofor") ata(kok("soforler/" + uid), { ad, renk, eposta: eposta(e), aktif: true, olusturma: Date.now() });
        else ata(kok("dukkanlar/" + uid), { ad, eposta: eposta(e), olusturma: Date.now() });
        kaydet(); return uid;
      },
      dinle(yol, cb, hataCb) {
        let iptal = false;
        const tam = kok(yol), d = { f: () => {
          if (iptal) return;
          if (soforKapali()) { iptal = true; return hataCb && hataCb(new SistemHatasi("PERMISSION_DENIED")); }
          cb(kopya(al(tam)));
        } };
        dinleyiciler.push(d); d.f(); kapatilacak.push(() => { dinleyiciler = dinleyiciler.filter(x => x !== d); });
      },
      dinleSorgu(yol, alan, deger, cb, hataCb) {
        let iptal = false;
        const tam = kok(yol), d = { f: () => {
          if (iptal) return;
          if (soforKapali()) { iptal = true; return hataCb && hataCb(new SistemHatasi("PERMISSION_DENIED")); }
          const v = al(tam) || {}, s = {};
          Object.entries(v).forEach(([k, x]) => { if (x && x[alan] === deger) s[k] = x; });
          cb(Object.keys(s).length ? kopya(s) : null);
        } };
        dinleyiciler.push(d); d.f(); kapatilacak.push(() => { dinleyiciler = dinleyiciler.filter(x => x !== d); });
      },
      oku: async yol => { oku(); return kopya(al(kok(yol))); },
      async yaz(yol, d) { oku(); ata(kok(yol), d); kaydet(); },
      async guncelle(yol, d) { oku(); Object.entries(d).forEach(([k, v]) => ata(kok(yol) + "/" + k, v)); kaydet(); },
      async ekle(yol, d) { oku(); const id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); d.id = id; ata(kok(yol) + "/" + id, d); kaydet(); return id; },
      async sil(yol) { oku(); ata(kok(yol), null); kaydet(); },
      baglanti(cb) { const f = () => cb(navigator.onLine !== false); f(); addEventListener("online", f); addEventListener("offline", f); },
      // Tek tıkla örnek restoran: The Central + dükkan hesabı + 3 şoför (hepsinin şifresi 123456)
      async demoKur() {
        oku();
        if (al("_demo/hesaplar/" + hesapAnahtar("dukkan@demo.be"))) return;
        const rid = "thecentral-demo", dk = hesapOlustur("dukkan@demo.be", "123456");
        ata("kullanicilar/" + dk, { restoran: rid, rol: "dukkan", ad: "The Central", eposta: "dukkan@demo.be" });
        ata("restoranlar/" + rid + "/bilgi", { ad: "The Central", adres: "Kerkstraat 34, 2290 Vorselaar", lat: 51.2019, lng: 4.7712, olusturan: dk, olusturma: Date.now() });
        ata("restoranlar/" + rid + "/dukkanlar/" + dk, { ad: "The Central", eposta: "dukkan@demo.be", olusturma: Date.now() });
        [["Taner", "#FB923C"], ["Görkem", "#60A5FA"], ["Güner", "#4ADE80"]].forEach(([ad, renk], i) => {
          const e = ["taner", "gorkem", "guner"][i] + "@demo.be", uid = hesapOlustur(e, "123456");
          ata("kullanicilar/" + uid, { restoran: rid, rol: "sofor", ad, eposta: e });
          ata("restoranlar/" + rid + "/soforler/" + uid, { ad, renk, eposta: e, aktif: true, olusturma: Date.now() + i });
        });
        kaydet();
      },
      demoHesaplar: () => { oku(); return Object.values(al("_demo/hesaplar") || {}).map(h => ({ eposta: h.eposta, ...(al("kullanicilar/" + h.uid) || {}) })); },
      demoSifirla() { durum = {}; kaydet(); oturumYaz(null); profilBildir(); },
    };
  }
  api.kullanici = () => kullanici;
  return api;
})();

// Hata kodunu kullanıcıya gösterilecek metne çevir
function hataMetni(e) {
  const k = (e && (e.code || e.message)) || "";
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(k)) return t("hGirisYanlis");
  if (/email-already-in-use/.test(k)) return t("hEpostaVar");
  if (/weak-password/.test(k)) return t("hSifreKisa");
  if (/invalid-email|missing-email/.test(k)) return t("hEpostaGecersiz");
  if (/too-many-requests/.test(k)) return t("hCokDeneme");
  if (/network-request-failed/.test(k)) return t("hAg");
  if (/requires-recent-login/.test(k)) return t("hTekrarGiris");
  if (/permission.denied/i.test(k)) return t("hYetki");
  return (e && e.message) || t("hBilinmeyen");
}
