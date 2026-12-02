// Lokal regelbas för svenska Marketplace- & Swish-bedrägerier
const SCAM_PATTERNS = [
  { regex: /swish(a|ar)?.*(f[öo]rskott|handpenning|frakt|idag|nu)/i, points: 35, reason: "Krav på förskotts-Swish eller fraktbetalning i förväg" },
  { regex: /(kan inte|hinner inte|bortrest|annan ort|jobbar).*(ses|m[öo]tas|h[äa]mta)/i, points: 30, reason: "Undanflykter mot att träffas och visa varan på plats" },
  { regex: /(postnord|dhl|schenker|instabox|budfirma).*(l[äa]nk|f[öo]rs[äa]kring|betala|epost|mejl|mail)/i, points: 45, reason: "Klassiskt bud-/fraktbedrägeri med betalningslänk" },
  { regex: /(m[åa]nga|flera).*(intresserade|h[öo]rt av sig|k[öo]a)/i, points: 20, reason: "Tidspress ('flera andra vill köpa') för att få dig att betala snabbt" },
  { regex: /(bankid|s[äa]kerhetskod|kortnummer|cvc)/i, points: 60, reason: "Uppmaning kring BankID eller kortuppgifter – extrem varning" },
  { regex: /(bit\.ly|tinyurl|postnord-|swish-|bankid-|\.xyz|\.top|\.shop)/i, points: 50, reason: "Misstänkt eller förkortad webblänk" }
];

const FLAGGED_NUMBERS = new Set(["0700000000", "0730000000"]);
const FLAGGED_INVOICES = new Set(["556000-0000", "123-4567"]);

function normalizeDigits(str) {
  return (str || "").replace(/[^\d]/g, "");
}

function analyzeMarketplaceRisk({ target, chatText, price }) {
  let score = 0;
  const reasons = [];

  const cleanTarget = (target || "").trim();
  const digits = normalizeDigits(cleanTarget);

  if (digits && FLAGGED_NUMBERS.has(digits)) {
    score += 75;
    reasons.push("Numret finns rapporterat i varningslistan.");
  }

  if (cleanTarget && /^https?:\/\//i.test(cleanTarget)) {
    score += 25;
    reasons.push("Extern länk angiven – kontrollera alltid domännamnet noga.");
  }

  const combinedText = `${cleanTarget}\n${chatText || ""}`;
  for (const rule of SCAM_PATTERNS) {
    if (rule.regex.test(combinedText)) {
      score += rule.points;
      reasons.push(rule.reason);
    }
  }

  if (price && Number(price) >= 1000 && /swish/i.test(combinedText) && !/ses|h[äa]mta/i.test(combinedText)) {
    score += 15;
    reasons.push("Högre belopp (≥ 1 000 kr) utan överenskommen upphämtning på plats.");
  }

  score = Math.min(score, 100);

  let level = "low";
  let badge = "Låg risk";
  let title = "Inga kända varningssignaler hittades";
  let advice = "Tips: Be ändå säljaren skicka en nytagen bild på varan med dagens datum bredvid innan du Swishar förskott.";

  if (score >= 50) {
    level = "high";
    badge = "Hög risk";
    title = "Varning för förskottsbedrägeri";
    advice = "Swisha INTE i förskott. Säljare av varor som inte finns använder nästan alltid brådska och ursäkter för att slippa ses. Kräv upphämtning på plats eller avbryt affären.";
  } else if (score >= 25) {
    level = "medium";
    badge = "Medelrisk";
    title = "Var försiktig – flera risksignaler";
    advice = "Kolla säljarens Facebook-profil (hur gammalt är kontot, finns vänner/historik?) och be om bild på varan med en handskriven lapp med dagens datum.";
  }

  return { score, level, badge, title, reasons, advice };
}

function renderRiskResult(result) {
  const card = document.getElementById("riskResultCard");
  card.className = `card result-card ${result.level}`;

  document.getElementById("riskBadge").textContent = result.badge;
  document.getElementById("riskScoreNumber").textContent = result.score;
  document.getElementById("riskTitle").textContent = result.title;

  // Uppdatera den cirkulära riskmätaren (omkrets = 2 * pi * 48 ≈ 301.6)
  const circumference = 301.6;
  const offset = circumference - (result.score / 100) * circumference;
  const gaugeFill = document.getElementById("gaugeFill");
  if (gaugeFill) {
    gaugeFill.style.strokeDashoffset = offset;
  }

  const list = document.getElementById("riskReasons");
  list.innerHTML = "";
  const items = result.reasons.length ? result.reasons : ["Inga direkta bedrägerimönster hittades i texten."];
  items.forEach(r => {
    const li = document.createElement("li");
    li.textContent = r;
    list.appendChild(li);
  });

  document.getElementById("riskAdvice").textContent = result.advice;
  card.classList.remove("hidden");
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// Brygga för Swift (AppIntents / Back Tap OCR / Share Extension)
window.receiveNativeScanResult = function (ocrText, extractedNumber = "") {
  if (extractedNumber) document.getElementById("swishInput").value = extractedNumber;
  if (ocrText) document.getElementById("chatContextInput").value = ocrText;
  const result = analyzeMarketplaceRisk({
    target: extractedNumber,
    chatText: ocrText,
    price: document.getElementById("priceInput").value
  });
  renderRiskResult(result);
};

// Fliknavigering
document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

// Klistra in från urklipp
document.getElementById("pasteBtn").addEventListener("click", async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) document.getElementById("swishInput").value = text.trim();
  } catch {
    alert("Klistra in direkt i fältet ovan.");
  }
});

// Kör riskanalys
document.getElementById("runRiskCheckBtn").addEventListener("click", () => {
  const target = document.getElementById("swishInput").value;
  const chatText = document.getElementById("chatContextInput").value;
  const price = document.getElementById("priceInput").value;
  renderRiskResult(analyzeMarketplaceRisk({ target, chatText, price }));
});

// Fakturakoll
document.getElementById("checkInvoiceBtn").addEventListener("click", () => {
  const val = document.getElementById("invoiceInput").value.trim();
  const box = document.getElementById("invoiceResult");
  if (!val) return;
  box.classList.remove("hidden");
  if (FLAGGED_INVOICES.has(val)) {
    box.textContent = "⚠️ Varning: Numret förekommer i varningslistor för bluffakturor.";
  } else {
    box.textContent = "✓ Inga direkta träffar i den lokala varningslistan. Kontrollera alltid mottagarnamn på Bolagsverket/Allabolag.";
  }
});

// Familjeskydd (lokal lagring)
function loadFamily() {
  const list = document.getElementById("familyList");
  const members = JSON.parse(localStorage.getItem("kollad_family") || "[]");
  list.innerHTML = members.length
    ? ""
    : "<p style='font-size:13px;color:#94A3B8;margin:0;'>Inga anhöriga tillagda ännu.</p>";

  members.forEach((m, idx) => {
    const row = document.createElement("div");
    row.className = "family-member";
    row.innerHTML = `<span><strong>${m.name}</strong> (${m.phone})</span><button type="button" data-idx="${idx}" class="close-btn">✕</button>`;
    row.querySelector("button").addEventListener("click", () => {
      members.splice(idx, 1);
      localStorage.setItem("kollad_family", JSON.stringify(members));
      loadFamily();
    });
    list.appendChild(row);
  });
}

document.getElementById("addFamilyBtn").addEventListener("click", () => {
  const name = document.getElementById("familyNameInput").value.trim();
  const phone = document.getElementById("familyPhoneInput").value.trim();
  if (!name || !phone) return;
  const members = JSON.parse(localStorage.getItem("kollad_family") || "[]");
  members.push({ name, phone });
  localStorage.setItem("kollad_family", JSON.stringify(members));
  document.getElementById("familyNameInput").value = "";
  document.getElementById("familyPhoneInput").value = "";
  loadFamily();
});

// Akuthjälp-modal
document.getElementById("openPanicBtn").addEventListener("click", () => {
  document.getElementById("panicModal").classList.remove("hidden");
});
document.getElementById("closePanicBtn").addEventListener("click", () => {
  document.getElementById("panicModal").classList.add("hidden");
});
document.getElementById("notifyFamilyPanicBtn").addEventListener("click", () => {
  const members = JSON.parse(localStorage.getItem("kollad_family") || "[]");
  if (!members.length) {
    alert("Lägg till en anhörig under fliken Familj först.");
    return;
  }
  const smsBody = encodeURIComponent("Akut larm från Kollad: Jag har fått ett misstänkt bedrägerisamtal eller meddelande och vill dubbelkolla med dig.");
  window.location.href = `sms:${members[0].phone}&body=${smsBody}`;
});

// Guide för Back Tap / Action-knapp
document.getElementById("setupShortcutBtn").addEventListener("click", () => {
  alert("Så aktiverar du snabbkoll:\n1. Öppna appen Genvägar på iPhone och välj 'Kolla skärmen med Kollad'.\n2. Gå till Inställningar → Hjälpmedel → Tryck → Tryck på baksidan (eller Action-knappen) och välj genvägen.");
});

loadFamily();
