// ==========================================
// KONFIGURATION FÖR KOLLAD BACKEND (server.js)
// ==========================================
const KOLLAD_API_BASE = "http://localhost:3000"; // Byt till din live-URL (t.ex. https://din-server.onrender.com) vid test på iPhone
const KOLLAD_APP_KEY = "kollad-mobile-secret-2026";

// Lokal regelbas (används både som snabb förkoll och som offline-fallback)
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

function getSettings() {
  return JSON.parse(localStorage.getItem("kollad_settings") || JSON.stringify({
    realtimeProtection: true,
    threatAlerts: true,
    highAmountRule: true
  }));
}

function saveSettingsToStorage(settings) {
  localStorage.setItem("kollad_settings", JSON.stringify(settings));
}

function applyProtectionUI() {
  const settings = getSettings();
  const isActive = settings.realtimeProtection !== false;

  const heroCard = document.getElementById("heroRadarCard");
  const heroText = document.getElementById("heroProtectionText");
  const heroBtn = document.getElementById("toggleRealtimeHeroBtn");
  const iconActive = document.getElementById("radarIconActive");
  const iconPaused = document.getElementById("radarIconPaused");
  const statusPill = document.getElementById("overallStatus");

  const shieldsHeading = document.getElementById("shieldsHeading");
  const shieldsSubtext = document.getElementById("shieldsSubtext");
  const shieldBadges = document.querySelectorAll(".shield-status-badge");

  if (heroCard) heroCard.classList.toggle("paused", !isActive);
  if (heroText) heroText.textContent = isActive ? "Realtidsskydd aktivt" : "Realtidsskydd pausat";
  if (heroBtn) heroBtn.textContent = isActive ? "Pausa skydd" : "Aktivera skydd";
  if (iconActive) iconActive.classList.toggle("hidden", !isActive);
  if (iconPaused) iconPaused.classList.toggle("hidden", isActive);

  if (statusPill) {
    statusPill.classList.toggle("paused", !isActive);
    statusPill.innerHTML = isActive
      ? '<span class="pulse-dot"></span> Aktivt skydd'
      : '<span class="pulse-dot"></span> Skydd pausat';
  }

  if (shieldsHeading) {
    shieldsHeading.textContent = isActive ? "Dina aktiva skyddslager" : "Skyddslager pausade";
  }
  if (shieldsSubtext) {
    shieldsSubtext.textContent = isActive
      ? "Kollad arbetar i bakgrunden på din iPhone för att stoppa bedrägerier innan pengar skickas."
      : "Realtidsskyddet är avstängt. Aktivera skydd igen för full bevakning i bakgrunden.";
  }

  shieldBadges.forEach(badge => {
    badge.classList.toggle("paused", !isActive);
    badge.textContent = isActive ? "På" : "Av";
  });
}

function setRealtimeProtection(enabled) {
  const settings = getSettings();
  saveSettingsToStorage({
    ...settings,
    realtimeProtection: Boolean(enabled)
  });
  applyProtectionUI();
}

function openPauseConfirmModal() {
  document.getElementById("confirmPauseModal")?.classList.remove("hidden");
}

function closePauseConfirmModal() {
  document.getElementById("confirmPauseModal")?.classList.add("hidden");
}

function getAlerts() {
  return JSON.parse(localStorage.getItem("kollad_alerts") || "[]");
}

function saveAlerts(alerts) {
  localStorage.setItem("kollad_alerts", JSON.stringify(alerts));
  updateAlertBadge();
}

function updateAlertBadge() {
  const settings = getSettings();
  const badge = document.getElementById("alertCountBadge");
  const alerts = getAlerts();
  if (!settings.threatAlerts || alerts.length === 0) {
    badge.classList.add("hidden");
    badge.textContent = "0";
    return;
  }
  badge.textContent = alerts.length > 99 ? "99+" : String(alerts.length);
  badge.classList.remove("hidden");
}

function addThreatAlert({ level, title, detail }) {
  const settings = getSettings();
  if (!settings.threatAlerts) return;
  if (level !== "high" && level !== "medium") return;

  const alerts = getAlerts();
  const now = new Date();
  const timeStr = now.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });

  alerts.unshift({
    id: Date.now(),
    level,
    title,
    detail,
    time: timeStr
  });

  saveAlerts(alerts.slice(0, 30));
}

function renderAlertsList() {
  const container = document.getElementById("alertsList");
  const alerts = getAlerts();
  if (!alerts.length) {
    container.innerHTML = "<p style='font-size:13.5px;color:#94A3B8;margin:0;'>Inga upptäckta hot sparade ännu.</p>";
    return;
  }

  container.innerHTML = alerts.map(item => `
    <div class="alert-entry ${item.level}">
      <div class="alert-entry-top">
        <span>${item.level === "high" ? "Hög risk" : "Medelrisk"}</span>
        <span>${item.time}</span>
      </div>
      <strong>${item.title}</strong>
      <p style="margin:4px 0 0;font-size:12.5px;color:#E2E8F0;">${item.detail}</p>
    </div>
  `).join("");
}

function normalizeDigits(str) {
  return (str || "").replace(/[^\d]/g, "");
}

function analyzeMarketplaceRiskLocal({ target, chatText, price }) {
  const settings = getSettings();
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

  if (settings.highAmountRule && price && Number(price) >= 1000 && /swish/i.test(combinedText) && !/ses|h[äa]mta/i.test(combinedText)) {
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

  return { score, level, badge, title, reasons, advice, source: "Lokal kontroll" };
}

// ==========================================
// AI-ANALYS MOT DIN server.js (/api/check)
// ==========================================
async function analyzeWithKolladAI({ target, chatText, price }) {
  const localResult = analyzeMarketplaceRiskLocal({ target, chatText, price });

  const parts = [];
  if (target?.trim()) parts.push(`Mottagare / Länk / Nummer: ${target.trim()}`);
  if (chatText?.trim()) parts.push(`Meddelande / Chatt:\n${chatText.trim()}`);
  if (price) parts.push(`Angivet pris: ${price} kr`);

  const combinedPayload = parts.join("\n\n");
  if (!combinedPayload) {
    return localResult;
  }

  try {
    const resp = await fetch(`${KOLLAD_API_BASE}/api/check`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-key": KOLLAD_APP_KEY
      },
      body: JSON.stringify({
        text: combinedPayload,
        inActiveCall: false
      })
    });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const ai = await resp.json();
    const aiLevel = ["high", "medium", "low"].includes(ai.riskLevel) ? ai.riskLevel : localResult.level;

    // Kombinera högsta risknivå mellan AI och lokala regler
    const rank = { low: 1, medium: 2, high: 3 };
    const finalLevel = rank[aiLevel] >= rank[localResult.level] ? aiLevel : localResult.level;

    let score = localResult.score;
    if (finalLevel === "high") score = Math.max(score, 85);
    else if (finalLevel === "medium") score = Math.max(score, 45);
    else score = Math.min(score, 15);

    const badgeMap = {
      high: "Hög risk",
      medium: "Medelrisk",
      low: "Låg risk"
    };

    const reasons = [];
    if (ai.summary) reasons.push(ai.summary);
    localResult.reasons.forEach(r => {
      if (!reasons.includes(r)) reasons.push(r);
    });

    return {
      score,
      level: finalLevel,
      badge: badgeMap[finalLevel],
      title: ai.riskLabel || localResult.title,
      reasons,
      advice: ai.advice || localResult.advice,
      source: ai.source || "Kollad AI"
    };
  } catch (err) {
    console.warn("Kunde inte nå Kollad AI-servern, använder lokal analys:", err);
    return localResult;
  }
}

function renderRiskResult(result) {
  const card = document.getElementById("riskResultCard");
  card.className = `card result-card ${result.level}`;

  document.getElementById("riskBadge").textContent = result.badge;
  document.getElementById("riskScoreNumber").textContent = result.score;
  document.getElementById("riskTitle").textContent = result.title;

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

  if (result.level === "high" || result.level === "medium") {
    addThreatAlert({
      level: result.level,
      title: `${result.title} (${result.score}/100)`,
      detail: items[0]
    });
  }
}

window.receiveNativeScanResult = async function (ocrText, extractedNumber = "") {
  if (extractedNumber) document.getElementById("swishInput").value = extractedNumber;
  if (ocrText) document.getElementById("chatContextInput").value = ocrText;
  const result = await analyzeWithKolladAI({
    target: extractedNumber,
    chatText: ocrText,
    price: document.getElementById("priceInput").value
  });
  renderRiskResult(result);
};

// Snabbknapp i hero-kortet för att pausa/aktivera realtidsskydd med bekräftelse
document.getElementById("toggleRealtimeHeroBtn")?.addEventListener("click", () => {
  const settings = getSettings();
  const isCurrentlyActive = settings.realtimeProtection !== false;
  if (isCurrentlyActive) {
    openPauseConfirmModal();
  } else {
    setRealtimeProtection(true);
  }
});

document.getElementById("confirmPauseYesBtn")?.addEventListener("click", () => {
  setRealtimeProtection(false);
  closePauseConfirmModal();
});

document.getElementById("cancelPauseBtn")?.addEventListener("click", closePauseConfirmModal);
document.getElementById("closeConfirmPauseBtn")?.addEventListener("click", closePauseConfirmModal);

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

// Kör AI-riskanalys
document.getElementById("runRiskCheckBtn").addEventListener("click", async () => {
  const btn = document.getElementById("runRiskCheckBtn");
  const originalHtml = btn.innerHTML;
  const target = document.getElementById("swishInput").value;
  const chatText = document.getElementById("chatContextInput").value;
  const price = document.getElementById("priceInput").value;

  btn.disabled = true;
  btn.textContent = "Analyserar med Kollad AI...";

  try {
    const result = await analyzeWithKolladAI({ target, chatText, price });
    renderRiskResult(result);
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
});

// Fakturakoll (lokal + AI-koll via /api/check)
document.getElementById("checkInvoiceBtn").addEventListener("click", async () => {
  const val = document.getElementById("invoiceInput").value.trim();
  const box = document.getElementById("invoiceResult");
  if (!val) return;
  box.classList.remove("hidden");

  if (FLAGGED_INVOICES.has(val)) {
    box.textContent = "⚠️ Varning: Numret förekommer i varningslistor för bluffakturor.";
    addThreatAlert({
      level: "high",
      title: "Flaggad faktura / BG-nummer",
      detail: `Numret ${val} finns i varningslistan för bluffakturor.`
    });
    return;
  }

  box.textContent = "Kontrollerar fakturauppgifter...";
  try {
    const resp = await fetch(`${KOLLAD_API_BASE}/api/check`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-key": KOLLAD_APP_KEY
      },
      body: JSON.stringify({
        text: `Kontrollera bankgiro/plusgiro eller organisationsnummer på en faktura: ${val}`,
        inActiveCall: false
      })
    });
    if (!resp.ok) throw new Error("Serverfel");
    const ai = await resp.json();
    box.textContent = `${ai.riskLevel === "high" ? "⚠️" : "✓"} ${ai.summary} ${ai.advice}`;
  } catch {
    box.textContent = "✓ Inga direkta träffar i den lokala varningslistan. Kontrollera alltid mottagarnamn på Bolagsverket/Allabolag.";
  }
});

// Aviseringar-modal
document.getElementById("openAlertsBtn").addEventListener("click", () => {
  renderAlertsList();
  document.getElementById("alertsModal").classList.remove("hidden");
});
document.getElementById("closeAlertsBtn").addEventListener("click", () => {
  document.getElementById("alertsModal").classList.add("hidden");
});
document.getElementById("clearAlertsBtn").addEventListener("click", () => {
  saveAlerts([]);
  renderAlertsList();
});

// Inställningar-modal
document.getElementById("openSettingsBtn").addEventListener("click", () => {
  const settings = getSettings();
  document.getElementById("toggleRealtimeProtection").checked = settings.realtimeProtection !== false;
  document.getElementById("toggleThreatAlerts").checked = Boolean(settings.threatAlerts);
  document.getElementById("toggleHighAmountRule").checked = Boolean(settings.highAmountRule);
  document.getElementById("settingsModal").classList.remove("hidden");
});
document.getElementById("closeSettingsBtn").addEventListener("click", () => {
  document.getElementById("settingsModal").classList.add("hidden");
});
document.getElementById("saveSettingsBtn").addEventListener("click", () => {
  const updated = {
    realtimeProtection: document.getElementById("toggleRealtimeProtection").checked,
    threatAlerts: document.getElementById("toggleThreatAlerts").checked,
    highAmountRule: document.getElementById("toggleHighAmountRule").checked
  };
  saveSettingsToStorage(updated);
  applyProtectionUI();
  updateAlertBadge();
  document.getElementById("settingsModal").classList.add("hidden");
});

// Familjeskydd (lokal lagring + app-status)
function getFamilyMembers() {
  return JSON.parse(localStorage.getItem("kollad_family") || "[]");
}

function loadFamily() {
  const list = document.getElementById("familyList");
  const members = getFamilyMembers();
  list.innerHTML = members.length
    ? ""
    : "<p style='font-size:13px;color:#94A3B8;margin:0;'>Inga anhöriga tillagda ännu.</p>";

  members.forEach((m, idx) => {
    const hasApp = m.hasApp !== false;
    const row = document.createElement("div");
    row.className = "family-member";
    row.innerHTML = `
      <div>
        <strong>${m.name}</strong> (${m.phone})
        <span class="member-tag ${hasApp ? "" : "sms-only"}">${hasApp ? "Kollad-app" : "Endast SMS"}</span>
      </div>
      <button type="button" data-idx="${idx}" class="close-btn">✕</button>
    `;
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
  const hasApp = document.getElementById("familyHasAppInput").checked;
  if (!name || !phone) return;
  const members = getFamilyMembers();
  members.push({ name, phone, hasApp });
  localStorage.setItem("kollad_family", JSON.stringify(members));
  document.getElementById("familyNameInput").value = "";
  document.getElementById("familyPhoneInput").value = "";
  document.getElementById("familyHasAppInput").checked = true;
  loadFamily();
});

// Akuthjälp-modal: larma via appen eller via SMS
function showPanicStatus(message) {
  const box = document.getElementById("familyAlertStatus");
  box.textContent = message;
  box.classList.remove("hidden");
}

function sendSmsToMember(member) {
  const smsBody = encodeURIComponent("Akut larm från Kollad: Jag har fått ett misstänkt bedrägerisamtal eller meddelande och vill dubbelkolla med dig.");
  window.location.href = `sms:${member.phone}&body=${smsBody}`;
}

document.getElementById("openPanicBtn").addEventListener("click", () => {
  document.getElementById("familyAlertStatus").classList.add("hidden");
  document.getElementById("panicModal").classList.remove("hidden");
});

document.getElementById("closePanicBtn").addEventListener("click", () => {
  document.getElementById("panicModal").classList.add("hidden");
});

document.getElementById("notifyFamilyAppBtn").addEventListener("click", () => {
  const members = getFamilyMembers();
  if (!members.length) {
    showPanicStatus("Lägg till en anhörig under fliken Familj först.");
    return;
  }

  const appMember = members.find(m => m.hasApp !== false);
  if (!appMember) {
    showPanicStatus("Ingen anhörig är markerad med Kollad-appen. Använd 'Larma via SMS' eller markera anhörig under Familj.");
    return;
  }

  const payload = {
    recipientName: appMember.name,
    recipientPhone: appMember.phone,
    message: "Akut larm från Kollad: Misstänkt bedrägeri pågår – behöver hjälp att dubbelkolla.",
    timestamp: new Date().toISOString()
  };

  if (typeof window.sendKolladAppAlert === "function") {
    window.sendKolladAppAlert(payload);
  }

  showPanicStatus(`✓ Applarm skickat till ${appMember.name} i Kollad-appen. Behöver du snabbare kontakt kan du även skicka via SMS.`);
});

document.getElementById("notifyFamilySmsBtn").addEventListener("click", () => {
  const members = getFamilyMembers();
  if (!members.length) {
    showPanicStatus("Lägg till en anhörig under fliken Familj först.");
    return;
  }
  sendSmsToMember(members[0]);
});

// Guide för Back Tap / Action-knapp
document.getElementById("setupShortcutBtn").addEventListener("click", () => {
  alert("Så aktiverar du snabbkoll:\n1. Öppna appen Genvägar på iPhone och välj 'Kolla skärmen med Kollad'.\n2. Gå till Inställningar → Hjälpmedel → Tryck → Tryck på baksidan (eller Action-knappen) och välj genvägen.");
});

applyProtectionUI();
loadFamily();
updateAlertBadge();
