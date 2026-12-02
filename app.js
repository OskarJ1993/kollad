// ==========================================
// KONFIGURATION FÖR KOLLAD BACKEND PÅ RENDER
// ==========================================
const KOLLAD_API_BASE = "https://kollad-1.onrender.com";
const KOLLAD_APP_KEY = "kollad-mobile-secret-2026";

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

// ==========================================
// SERVER-ANROP MOT RENDER
// ==========================================
async function apiPost(endpoint, payload) {
  const resp = await fetch(`${KOLLAD_API_BASE}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-app-key": KOLLAD_APP_KEY
    },
    body: JSON.stringify(payload)
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Serverfel (${resp.status})`);
  }
  return data;
}

let sessionAlerts = [];

function getFamilyCode() {
  return (localStorage.getItem("kollad_family_code") || "KOLLAD-DEMO").trim().toUpperCase();
}

function updateAlertBadge() {
  const settings = getSettings();
  const badge = document.getElementById("alertCountBadge");
  if (!settings.threatAlerts || sessionAlerts.length === 0) {
    badge.classList.add("hidden");
    badge.textContent = "0";
    return;
  }
  badge.textContent = sessionAlerts.length > 99 ? "99+" : String(sessionAlerts.length);
  badge.classList.remove("hidden");
}

async function syncAlertsFromServer() {
  try {
    const resp = await fetch(`${KOLLAD_API_BASE}/api/group/${encodeURIComponent(getFamilyCode())}`, {
      headers: { "x-app-key": KOLLAD_APP_KEY }
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (Array.isArray(data.events)) {
      sessionAlerts = data.events.map(ev => ({
        id: ev.id,
        level: ev.severity || "high",
        title: ev.sender || "Upptäckt hot",
        detail: ev.summary || ev.snippet || "",
        time: ev.time || ""
      }));
      updateAlertBadge();
    }
  } catch {
    // Ignorera nätverksfel vid start
  }
}

async function addThreatAlert({ level, title, detail }) {
  const settings = getSettings();
  if (!settings.threatAlerts) return;
  if (level !== "high" && level !== "medium") return;

  const nowStr = new Date().toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
  sessionAlerts.unshift({
    id: String(Date.now()),
    level,
    title,
    detail,
    time: nowStr
  });
  updateAlertBadge();

  try {
    await apiPost("/api/group/event", {
      code: getFamilyCode(),
      sender: title,
      snippet: detail,
      summary: detail
    });
  } catch {
    // Servern hanterar loggning när uppkoppling finns
  }
}

function renderAlertsList() {
  const container = document.getElementById("alertsList");
  if (!sessionAlerts.length) {
    container.innerHTML = "<p style='font-size:13.5px;color:#94A3B8;margin:0;'>Inga upptäckta hot sparade ännu.</p>";
    return;
  }

  container.innerHTML = sessionAlerts.map(item => `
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

async function analyzeWithRenderServer({ target, chatText, price }) {
  const settings = getSettings();
  const parts = [];
  if (target?.trim()) parts.push(`Mottagare / Länk / Nummer: ${target.trim()}`);
  if (chatText?.trim()) parts.push(`Meddelande / Chatt:\n${chatText.trim()}`);
  if (price) parts.push(`Angivet pris: ${price} kr`);
  if (settings.highAmountRule && price && Number(price) >= 1000) {
    parts.push("Regel aktiv: Varning vid högt belopp (>= 1 000 kr) utan upphämtning.");
  }

  const textPayload = parts.join("\n\n");
  if (!textPayload) {
    throw new Error("Ange ett Swish-nummer, en länk, chatttext eller ett pris att analysera.");
  }

  const ai = await apiPost("/api/check", {
    text: textPayload,
    inActiveCall: false,
    familyCode: getFamilyCode()
  });

  const level = ["high", "medium", "low"].includes(ai.riskLevel) ? ai.riskLevel : "low";
  const scoreMap = { high: 88, medium: 52, low: 12 };
  const badgeMap = { high: "Hög risk", medium: "Medelrisk", low: "Låg risk" };

  return {
    score: scoreMap[level],
    level,
    badge: badgeMap[level],
    title: ai.riskLabel || (level === "low" ? "INGA NEGATIVA TRÄFFAR" : "Analys klar"),
    reasons: ai.summary ? [ai.summary] : ["Granskad av Kollad-servern."],
    advice: ai.advice || "Att inga varningar hittats garanterar inte att det är säkert – swisha aldrig i förskott utan trygghet och lämna aldrig ut BankID."
  };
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
  result.reasons.forEach(r => {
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
      detail: result.reasons[0] || ""
    });
  }
}

window.receiveNativeScanResult = async function (ocrText, extractedNumber = "") {
  if (extractedNumber) document.getElementById("swishInput").value = extractedNumber;
  if (ocrText) document.getElementById("chatContextInput").value = ocrText;

  try {
    const result = await analyzeWithRenderServer({
      target: extractedNumber,
      chatText: ocrText,
      price: document.getElementById("priceInput").value
    });
    renderRiskResult(result);
  } catch (err) {
    alert(err.message || "Kunde inte analysera via servern.");
  }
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

// Kör AI-riskanalys mot Render
document.getElementById("runRiskCheckBtn").addEventListener("click", async () => {
  const btn = document.getElementById("runRiskCheckBtn");
  const originalHtml = btn.innerHTML;
  const target = document.getElementById("swishInput").value;
  const chatText = document.getElementById("chatContextInput").value;
  const price = document.getElementById("priceInput").value;

  btn.disabled = true;
  btn.textContent = "Söker och analyserar...";

  try {
    const result = await analyzeWithRenderServer({ target, chatText, price });
    renderRiskResult(result);
  } catch (err) {
    alert(err.message || "Fel vid anslutning till Kollad-servern.");
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
});

// Fakturakoll via Render (/api/check)
document.getElementById("checkInvoiceBtn").addEventListener("click", async () => {
  const val = document.getElementById("invoiceInput").value.trim();
  const box = document.getElementById("invoiceResult");
  if (!val) return;
  box.classList.remove("hidden");
  box.textContent = "Kontrollerar mot servern...";

  try {
    const ai = await apiPost("/api/check", {
      text: `Kontrollera faktura / bankgiro / plusgiro / organisationsnummer: ${val}`,
      inActiveCall: false
    });
    const icon = ai.riskLevel === "high" ? "⚠️" : ai.riskLevel === "medium" ? "!" : "✓";
    box.textContent = `${icon} ${ai.summary} ${ai.advice}`;
    if (ai.riskLevel === "high" || ai.riskLevel === "medium") {
      addThreatAlert({
        level: ai.riskLevel,
        title: `Fakturakoll: ${val}`,
        detail: ai.summary
      });
    }
  } catch (err) {
    box.textContent = `Kunde inte kontrollera fakturan: ${err.message}`;
  }
});

// Aviseringar-modal
document.getElementById("openAlertsBtn").addEventListener("click", async () => {
  await syncAlertsFromServer();
  renderAlertsList();
  document.getElementById("alertsModal").classList.remove("hidden");
});
document.getElementById("closeAlertsBtn").addEventListener("click", () => {
  document.getElementById("alertsModal").classList.add("hidden");
});
document.getElementById("clearAlertsBtn").addEventListener("click", async () => {
  sessionAlerts = [];
  updateAlertBadge();
  renderAlertsList();

  try {
    await fetch(`${KOLLAD_API_BASE}/api/group/${encodeURIComponent(getFamilyCode())}`, {
      method: "DELETE",
      headers: { "x-app-key": KOLLAD_APP_KEY }
    });
  } catch {
    // Ignorera nätverksfel
  }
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

// Familjeskydd
let sessionFamilyMembers = [];

function loadFamily() {
  const list = document.getElementById("familyList");
  list.innerHTML = sessionFamilyMembers.length
    ? ""
    : "<p style='font-size:13px;color:#94A3B8;margin:0;'>Inga anhöriga tillagda ännu.</p>";

  sessionFamilyMembers.forEach((m, idx) => {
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
      sessionFamilyMembers.splice(idx, 1);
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
  sessionFamilyMembers.push({ name, phone, hasApp });
  document.getElementById("familyNameInput").value = "";
  document.getElementById("familyPhoneInput").value = "";
  document.getElementById("familyHasAppInput").checked = true;
  loadFamily();
});

// Akuthjälp-modal: larma via servern/appen eller via SMS
function showPanicStatus(message) {
  const box = document.getElementById("familyAlertStatus");
  box.textContent = message;
  box.classList.remove("hidden");
}

function formatSmsNumber(phone) {
  return String(phone || "").replace(/[^\d+]/g, "").trim();
}

function buildSmsMessage(member) {
  const namePart = member?.name ? ` (${member.name})` : "";
  return `Akut larm från Kollad${namePart}: Jag har fått ett misstänkt bedrägerisamtal eller meddelande och vill dubbelkolla med dig.`;
}

async function sendSmsToMember(member) {
  const cleanPhone = formatSmsNumber(member?.phone);
  if (!cleanPhone) {
    showPanicStatus("Ogiltigt mobilnummer på anhörig.");
    return;
  }

  const bodyText = buildSmsMessage(member);

  if (typeof window.KolladNativeSms?.composeSms === "function") {
    try {
      await window.KolladNativeSms.composeSms({
        phone: cleanPhone,
        body: bodyText
      });
      showPanicStatus(`✓ SMS-fönster öppnat för ${member.name} (${cleanPhone}).`);
      return;
    } catch (err) {
      console.warn("Native SMS misslyckades, provar sms:-länk:", err);
    }
  }

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const separator = isIOS ? "&" : "?";
  const smsUrl = `sms:${encodeURIComponent(cleanPhone)}${separator}body=${encodeURIComponent(bodyText)}`;
  window.location.href = smsUrl;
}

document.getElementById("openPanicBtn").addEventListener("click", () => {
  document.getElementById("familyAlertStatus").classList.add("hidden");
  document.getElementById("panicModal").classList.remove("hidden");
});

document.getElementById("closePanicBtn").addEventListener("click", () => {
  document.getElementById("panicModal").classList.add("hidden");
});

document.getElementById("notifyFamilyAppBtn").addEventListener("click", async () => {
  if (!sessionFamilyMembers.length) {
    showPanicStatus("Lägg till en anhörig under fliken Familj först.");
    return;
  }

  const appMember = sessionFamilyMembers.find(m => m.hasApp !== false);
  if (!appMember) {
    showPanicStatus("Ingen anhörig är markerad med Kollad-appen. Använd 'Larma via SMS'.");
    return;
  }

  try {
    await apiPost("/api/group/event", {
      code: getFamilyCode(),
      sender: appMember.name,
      snippet: `Akut larm (${appMember.phone})`,
      summary: "Akut larm från Kollad: Misstänkt bedrägeri pågår – behöver hjälp att dubbelkolla."
    });
    if (typeof window.sendKolladAppAlert === "function") {
      window.sendKolladAppAlert({
        recipientName: appMember.name,
        recipientPhone: appMember.phone,
        message: "Akut larm från Kollad: Misstänkt bedrägeri pågår – behöver hjälp att dubbelkolla.",
        timestamp: new Date().toISOString()
      });
    }
    showPanicStatus(`✓ Applarm skickat via servern till ${appMember.name}.`);
  } catch (err) {
    showPanicStatus(`Kunde inte skicka applarm: ${err.message}`);
  }
});

document.getElementById("notifyFamilySmsBtn").addEventListener("click", async () => {
  if (!sessionFamilyMembers.length) {
    showPanicStatus("Lägg till en anhörig under fliken Familj först.");
    return;
  }
  await sendSmsToMember(sessionFamilyMembers[0]);
});

// Guide för Back Tap / Action-knapp
document.getElementById("setupShortcutBtn").addEventListener("click", () => {
  alert("Så aktiverar du snabbkoll:\n1. Öppna appen Genvägar på iPhone och välj 'Kolla skärmen med Kollad'.\n2. Gå till Inställningar → Hjälpmedel → Tryck → Tryck på baksidan (eller Action-knappen) och välj genvägen.");
});

applyProtectionUI();
loadFamily();
updateAlertBadge();
syncAlertsFromServer();
