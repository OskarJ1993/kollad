const state = {
  smsActive: true,
  safariActive: true,
  trialActive: true,
  radarFilter: "all",
  alerts: [
    {
      id: "postnord-tull",
      category: "paket",
      risk: "Hög risk",
      title: "PostNord: 'Paket har anlänt – betala tullavgift'",
      meta: "SMS • Vanligast i veckan",
      summary: "Bluff-SMS ber om kortbetalning på omdirigeringssida innan leverans.",
      shareText: "Varning från Kollad: Falska PostNord-SMS om tullavgift cirkulerar. Klicka inte på länken och ange inga kortuppgifter."
    },
    {
      id: "nytt-nummer",
      category: "swish",
      risk: "Hög risk",
      title: "Swish-bluff: 'Hej mamma, nytt nummer'",
      meta: "SMS & WhatsApp • Aktiv våg",
      summary: "Bedragare utger sig för att vara anhörig med trasig mobil och ber om snabb överföring.",
      shareText: "Varning från Kollad: Bedragare skickar SMS om 'nytt nummer' och ber om Swish. Ring alltid upp på det gamla numret först."
    },
    {
      id: "skatteverket-aterbaring",
      category: "myndighet",
      risk: "Varning",
      title: "Skatteverket: 'Du har ett nytt meddelande'",
      meta: "SMS & länk • Pågående",
      summary: "Länkar till kopierade inloggningssidor för att komma åt konto- eller kortuppgifter.",
      shareText: "Varning från Kollad: Se upp för falska meddelanden som utger sig för att vara från Skatteverket."
    }
  ]
};

const navButtons = document.querySelectorAll(".nav-item");
const tabViews = document.querySelectorAll(".tab-view");

const homeSmsToggle = document.getElementById("homeSmsToggle");
const protSmsToggle = document.getElementById("protSmsToggle");
const protSafariToggle = document.getElementById("protSafariToggle");
const homeSmsPill = document.getElementById("homeSmsPill");
const homeSafariPill = document.getElementById("homeSafariPill");

const quickScanInput = document.getElementById("quickScanInput");
const clearScanBtn = document.getElementById("clearScanBtn");
const quickScanBtn = document.getElementById("quickScanBtn");
const quickScanResult = document.getElementById("quickScanResult");

const deepCheckTextarea = document.getElementById("deepCheckTextarea");
const deepCheckBtn = document.getElementById("deepCheckBtn");
const deepCheckResult = document.getElementById("deepCheckResult");

const homeRadarList = document.getElementById("homeRadarList");
const alertsFeed = document.getElementById("alertsFeed");
const alertCountBadge = document.getElementById("alertCountBadge");
const alertsCounterText = document.getElementById("alertsCounterText");

const toggleTrialBtn = document.getElementById("toggleTrialBtn");
const trialStatusTag = document.getElementById("trialStatusTag");
const trialFeedback = document.getElementById("trialFeedback");
const proBadge = document.getElementById("proBadge");

function switchTab(targetId) {
  navButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.target === targetId);
  });
  tabViews.forEach((view) => {
    view.classList.toggle("active", view.id === targetId);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function syncProtectionUI() {
  homeSmsToggle.checked = state.smsActive;
  protSmsToggle.checked = state.smsActive;
  protSafariToggle.checked = state.safariActive;

  homeSmsPill.textContent = state.smsActive ? "Aktivt" : "Pausat";
  homeSmsPill.className = state.smsActive ? "badge-active" : "badge-paused";

  homeSafariPill.textContent = state.safariActive ? "Aktivt" : "Pausat";
  homeSafariPill.className = state.safariActive ? "badge-active" : "badge-paused";
}

function syncTrialUI() {
  trialStatusTag.textContent = state.trialActive ? "7 dagars trial aktiv" : "Gratisversion (begränsad)";
  proBadge.textContent = state.trialActive ? "7d Trial" : "Gratis";
}

function analyzeContent(rawText) {
  const text = (rawText || "").trim();
  const lower = text.toLowerCase();

  if (!text) {
    return {
      level: "warn",
      headline: "Klistra in ett SMS eller en länk först",
      detail: "Skriv eller klistra in meddelandet eller webbadressen du vill kontrollera."
    };
  }

  const highRiskSignals = [
    "tullavgift",
    "betala avgift",
    "nytt nummer",
    "swisha",
    "skatteåterbäring",
    "spärrat konto",
    "verifiera ditt konto",
    "http://"
  ];

  const suspiciousDomains = [
    "-se.com",
    "postnord-paket",
    "postnord-avgift",
    "klarna-kund",
    "bankid-sakerhet"
  ];

  const hasHighRisk = highRiskSignals.some((word) => lower.includes(word));
  const hasBadDomain = suspiciousDomains.some((dom) => lower.includes(dom));

  if (hasHighRisk || hasBadDomain) {
    return {
      level: "danger",
      headline: "Hög risk – sannolikt bluff / smishing",
      detail: "Klicka inte på länken, skicka inga pengar och lämna aldrig kort- eller BankID-uppgifter via meddelandet."
    };
  }

  const hasLink = lower.includes("http://") || lower.includes("https://") || lower.includes("www.");
  if (hasLink) {
    return {
      level: "warn",
      headline: "Medel risk – granska avsändaren noga",
      detail: "Meddelandet innehåller en länk. Öppna hellre den officiella appen eller hemsidan direkt i stället för att klicka i SMS:et."
    };
  }

  return {
    level: "safe",
    headline: "Inga tydliga bluffsignaler hittade",
    detail: "Texten visar inga klassiska bluffmönster just nu, men var alltid vaksam om någon pressar dig till snabb betalning."
  };
}

function renderResult(container, res) {
  container.className = `result-box ${res.level}`;
  container.innerHTML = `<strong>${res.headline}</strong><div>${res.detail}</div>`;
}

async function shareWarning(text) {
  try {
    if (navigator.share) {
      await navigator.share({ title: "Kollad – Bluffvarning", text });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      alert("Varningen kopierades till urklipp så du kan klistra in den i chatten.");
    }
  } catch {
    // Avbruten delning ignoreras
  }
}

function renderRadar() {
  alertCountBadge.textContent = String(state.alerts.length);
  alertsCounterText.textContent = `${state.alerts.length} aktiva`;

  // 1. Kompakt Bluffradar på startsidan (de 2 översta)
  homeRadarList.innerHTML = "";
  state.alerts.slice(0, 2).forEach((item) => {
    const row = document.createElement("div");
    row.className = "radar-row";
    row.innerHTML = `
      <div class="radar-row-info">
        <div class="radar-row-title">${item.title}</div>
        <div class="radar-row-meta">${item.meta}</div>
      </div>
      <button type="button" class="mini-share-btn">Dela varning</button>
    `;
    row.querySelector(".mini-share-btn").addEventListener("click", () => shareWarning(item.shareText));
    homeRadarList.appendChild(row);
  });

  // 2. Fullständig Bluffradar under fliken Bluffradar
  const visibleAlerts =
    state.radarFilter === "all"
      ? state.alerts
      : state.alerts.filter((a) => a.category === state.radarFilter);

  alertsFeed.innerHTML = "";
  visibleAlerts.forEach((item) => {
    const el = document.createElement("div");
    el.className = "alert-item";
    el.innerHTML = `
      <div class="alert-item-top">
        <span class="alert-title">${item.title}</span>
        <span class="risk-pill">${item.risk}</span>
      </div>
      <p class="alert-msg">${item.summary}</p>
      <button type="button" class="share-btn">Dela varning</button>
    `;
    el.querySelector(".share-btn").addEventListener("click", () => shareWarning(item.shareText));
    alertsFeed.appendChild(el);
  });
}

// Händelser
navButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.target));
});

document.getElementById("goToProtectionBtn").addEventListener("click", () => switchTab("tab-protection"));
document.getElementById("headerShieldBtn").addEventListener("click", () => switchTab("tab-protection"));
document.getElementById("headerAlertsBtn").addEventListener("click", () => switchTab("tab-alerts"));
document.getElementById("openFullRadarBtn").addEventListener("click", () => switchTab("tab-alerts"));

homeSmsToggle.addEventListener("change", (e) => {
  state.smsActive = e.target.checked;
  syncProtectionUI();
});

protSmsToggle.addEventListener("change", (e) => {
  state.smsActive = e.target.checked;
  syncProtectionUI();
});

protSafariToggle.addEventListener("change", (e) => {
  state.safariActive = e.target.checked;
  syncProtectionUI();
});

clearScanBtn.addEventListener("click", () => {
  quickScanInput.value = "";
  quickScanResult.className = "result-box hidden";
  quickScanInput.focus();
});

quickScanBtn.addEventListener("click", () => {
  renderResult(quickScanResult, analyzeContent(quickScanInput.value));
});

quickScanInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    renderResult(quickScanResult, analyzeContent(quickScanInput.value));
  }
});

document.querySelectorAll(".chip-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    deepCheckTextarea.value = chip.dataset.sample || "";
    renderResult(deepCheckResult, analyzeContent(deepCheckTextarea.value));
  });
});

deepCheckBtn.addEventListener("click", () => {
  renderResult(deepCheckResult, analyzeContent(deepCheckTextarea.value));
});

document.querySelectorAll(".filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    state.radarFilter = pill.dataset.filter || "all";
    renderRadar();
  });
});

document.getElementById("addReportBtn").addEventListener("click", () => {
  const input = document.getElementById("reportTitleInput");
  const val = input.value.trim();
  if (!val) return;

  state.alerts.unshift({
    id: `user-${Date.now()}`,
    category: "paket",
    risk: "Rapporterad",
    title: val,
    meta: "Inrapporterad nu • Sverige",
    summary: "Användarrapporterad misstänkt bluff i Kollads Bluffradar.",
    shareText: `Varning från Kollad: ${val}. Var försiktig med länkar och okända avsändare.`
  });
  input.value = "";
  renderRadar();
});

document.getElementById("verifySetupBtn").addEventListener("click", () => {
  const feedback = document.getElementById("setupFeedback");
  feedback.textContent =
    `SMS-filter: ${state.smsActive ? "Aktivt" : "Avstängt"} • Safari-skydd: ${state.safariActive ? "Aktivt" : "Avstängt"}. ` +
    "I skarp iOS-app synkas detta mot KolladSMSFilter och KolladSafariGuard.";
});

toggleTrialBtn.addEventListener("click", () => {
  state.trialActive = !state.trialActive;
  syncTrialUI();
  trialFeedback.textContent = state.trialActive
    ? "7-dagars gratis provperiod är aktiv (39 kr/mån eller 299 kr/år efter dag 7)."
    : "Provperiod pausad – du använder nu grundläget med Bluffradarn.";
});

// Initiera
syncProtectionUI();
syncTrialUI();
renderRadar();
