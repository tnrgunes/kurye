// Kurye — fişi yapay zekâ (Claude) ile okuma. İsteğe bağlı: tablette API anahtarı girilmediyse hiç çalışmaz,
// bedava okuma (js/fis.js, Tesseract) kullanılır. Hata olursa da otomatik olarak bedava okumaya dönülür.
//
// API anahtarı SADECE bu cihazın tarayıcısında (localStorage) saklanır: koda, GitHub'a ya da Firebase'e girmez,
// şoförler göremez. Anahtarı Anthropic Console'da bir harcama limitiyle oluşturun.

const YZ = {
  sdk: "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.20.0/+esm",
  sema: "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.20.0/helpers/json-schema/+esm",
  modeller: [
    { id: "claude-opus-5-6", ad: "Claude Opus 5.6" },
    { id: "claude-haiku-5-5", ad: "Claude Haiku 5.5" },
  ],
};

const FisOkuYZ = (() => {
  const ANAHTAR = "kurye-yz-anahtar", MODEL = "kurye-yz-model";
  const oku_ = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const yaz_ = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} };
  let moduller = null;

  const SEMA = {
    type: "object",
    properties: {
      adres: { type: "string", description: "Teslimat adresi (Leveradres): 'Sokak Numara, PostaKodu Şehir'. Yoksa boş." },
      musteri: { type: "string", description: "Müşterinin adı soyadı. Yoksa boş." },
      telefon: { type: "string", description: "Müşterinin telefonu, fişte yazdığı gibi. Yoksa boş." },
      odeme: { type: "string", enum: ["odendi", "nakit", "bilinmiyor"] },
      tutar: { type: "string", description: "Totaal, virgüllü (ör. 26,00). Yoksa boş." },
      not: { type: "string", description: "Sadece teslimatla ilgili not (zil, kat, kapı). Ürün notları değil. Yoksa boş." },
      siparis_no: { type: "string", description: "Bestelling numarası, sadece rakamlar. Yoksa boş." },
    },
    required: ["adres", "musteri", "telefon", "odeme", "tutar", "not", "siparis_no"],
    additionalProperties: false,
  };

  function talimat() {
    return `You read photos of Belgian takeaway delivery receipts (mostly printed by Bestelmandje, in Dutch) and return the order data.
- The restaurant's own address and phone are printed at the top (${DUKKAN.adres || "the first lines"}): never return those.
- The delivery address is under "Leveradres". Return it as "Street Number, Postcode City", e.g. "Proostlaan 24, 2290 Vorselaar". If the town is repeated on the street line, drop it there. Keep "bus" numbers.
- Payment: "NIET BETAALD", "Contant" or cash on delivery means "nakit"; "Betaald" (paid online) means "odendi"; otherwise "bilinmiyor".
- "Opmerking" lines indented under a product are kitchen notes, not delivery notes. Only put real delivery remarks (doorbell, floor, door) in "not".
- tutar is the "Totaal" amount with a comma as decimal separator.
- Use an empty string for anything you cannot read with confidence. Never guess digits.`;
  }

  // Fotoğrafı küçült (en uzun kenar 1600 px, JPEG): okuma için yeterli, gönderilen veri ve maliyet azalır
  async function kucult(dosya) {
    const url = URL.createObjectURL(dosya);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(t("fisOkunamadi"))); i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const kc = document.createElement("canvas"), kk = 160 / Math.max(c.width, c.height); kc.width = Math.round(c.width * kk); kc.height = Math.round(c.height * kk);
      kc.getContext("2d").drawImage(c, 0, 0, kc.width, kc.height);
      return { b64: c.toDataURL("image/jpeg", 0.85).split(",")[1], onizleme: kc.toDataURL("image/jpeg", 0.7) };
    } finally { URL.revokeObjectURL(url); }
  }

  async function oku(dosya) {
    const anahtar = oku_(ANAHTAR); if (!anahtar) throw new Error("anahtar yok");
    const model = oku_(MODEL) || YZ.modeller[0].id;
    if (!moduller) moduller = Promise.all([import(YZ.sdk), import(YZ.sema)]).catch(e => { moduller = null; throw e; });
    const [[{ default: Anthropic }, { jsonSchemaOutputFormat }], foto] = await Promise.all([moduller, kucult(dosya)]);
    const client = new Anthropic({ apiKey: anahtar, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 45000 });
    const bas = performance.now();
    const istek = {
      model, max_tokens: 4000,
      output_config: { effort: "low", format: jsonSchemaOutputFormat(SEMA) },
      system: talimat(),
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: foto.b64 } },
        { type: "text", text: "Read this receipt." },
      ] }],
    };
    // Opus 5.6: güvenlik sınıflandırıcısı nadiren reddederse sunucu tarafında başka modelle devam etsin
    if (model.startsWith("claude-opus")) { istek.betas = ["server-side-fallback-2026-07-01"]; istek.fallbacks = "default"; }
    const yanit = await client.beta.messages.parse(istek);
    if (yanit.stop_reason !== "end_turn" || !yanit.parsed_output) throw new Error("yz: " + yanit.stop_reason);
    const v = yanit.parsed_output;
    const tel = v.telefon && FisOku.telefonGecerli(v.telefon) ? v.telefon : (v.telefon || null);
    return {
      kaynak: "yz", model: yanit.model, onizleme: foto.onizleme, sureMs: Math.round(performance.now() - bas),
      adres: v.adres || null, adresAdaylari: v.adres ? [v.adres] : [], musteri: v.musteri || null,
      tel, telSupheli: !!v.telefon && !FisOku.telefonGecerli(v.telefon),
      odeme: v.odeme === "bilinmiyor" ? null : v.odeme, tutar: v.tutar || null, not: v.not || null,
      no: (v.siparis_no || "").replace(/\D/g, "") || null,
      metin: JSON.stringify(v, null, 2), kaliteUyari: null,
    };
  }

  return {
    acikMi: () => !!oku_(ANAHTAR),
    oku,
    anahtarVarMi: () => !!oku_(ANAHTAR),
    ayarla(anahtar, model) { if (anahtar !== undefined) yaz_(ANAHTAR, anahtar.trim()); if (model) yaz_(MODEL, model); },
    model: () => oku_(MODEL) || YZ.modeller[0].id,
  };
})();
