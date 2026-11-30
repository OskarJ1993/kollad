const state = {
  realtimeActive: true,
  strictLinks: true,
  urgencyDetection: true,
  statusPage: 1,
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

const homeRealtimeToggle = document.getElementById("homeRealtimeToggle");
const protRealtimeToggle = document.getElementById("protRealtimeToggle");
const rtStrictLinksToggle = document.getElementById("rtStrictLinksToggle");
const rtUrgencyToggle = document.getElementById("rtUrgencyToggle");

const homeRealtimePill = document.getElementById("homeRealtimePill");
const subSmsStatus = document.getElementById("subSmsStatus");
const subSafariStatus = document.getElementById("subSafariStatus");
const subEngineStatus = document.getElementById("subEngineStatus");

const incSmsDot = document.getElementById("incSmsDot");
const incSafariDot = document.getElementById("incSafariDot");
const incLiveDot = document.getElementById("incLiveDot");

const rtLiveBanner = document.getElementById("rtLiveBanner");
const rtLiveBannerText = document.getElementById("rtLiveBannerText");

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

function setStatusPage(pageNum) {
  state.statusPage = pageNum;
  [1, 2, 3].forEach((num) => {
    const pageEl = document.getElementById(`statusPage${num}`);
    if (pageEl) pageEl.classList.toggle("active", num === pageNum);
  });
  document.querySelectorAll(".page-dots .dot").forEach((dot) => {
    dot.classList.toggle("active", Number(dot.dataset.page) === pageNum);
  });
}

// Swajp sidled på statuskort
const statusCarousel = document.getElementById("statusCarousel");
let touchStartX = 0;
let touchStartY = 0;

if (statusCarousel) {
  statusCarousel.addEventListener(
    "touchstart",
    (e) => {
      if (!e.touches || e.touches.length === 0) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );

  statusCarousel.addEventListener(
    "touchend",
    (e) => {
      if (!e.changedTouches || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;

      if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;

      if (dx < 0 && state.statusPage < 3) {
        setStatusPage(state.statusPage + 1);
      } else if (dx > 0 && state.statusPage > 1) {
        setStatusPage(state.statusPage - 1);
      }
    },
    { passive: true }
  );
}

function syncProtectionUI() {
  const on = state.realtimeActive;
  homeRealtimeToggle.checked = on;
  protRealtimeToggle.checked = on;
  rtStrictLinksToggle.checked = state.strictLinks;
  rtUrgencyToggle.checked = state.urgencyDetection;

  homeRealtimePill.textContent = on ? "Aktivt" : "Pausat";
  homeRealtimePill.className = on ? "badge-active" : "badge-paused";

  subSmsStatus.textContent = on
    ? "Ingår i Realtime Guard • Aktivt"
    : "Pausat (aktivera Realtime Guard)";
  subSafariStatus.textContent = on
    ? "Ingår i Realtime Guard • Aktivt"
    : "Pausat (aktivera Realtime Guard)";
  subEngineStatus.textContent = on
    ? "100% lokalt • Ingen data skickas"
    : "Realtidsanalys är pausad";

  [incSmsDot, incSafariDot, incLiveDot].forEach((el) => {
    if (!el) return;
    el.textContent = on ? "✓" : "–";
    el.classList.toggle("off", !on);
  });

  if (!on) {
    rtLiveBanner.className = "rt-live-banner paused";
    rtLiveBannerText.textContent = "Realtime Guard är pausad – tryck Skanna nu för manuell koll";
  } else {
    runRealtimePreview(quickScanInput.value);
  }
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
    "bankid-sakerhet",
    "xn--"
  ];

  const shorteners = ["bit.ly/", "tinyurl.com/", "t.co/", "rb.gy/"];
  const urgencyWords = ["brådskande", "inom 24 timmar", "senast idag", "spärras", "tullavgift", "swisha"];

  const hasHighRisk =
    highRiskSignals.some((word) => lower.includes(word)) ||
    (state.urgencyDetection && urgencyWords.some((w) => lower.includes(w)));

  const hasBadDomain =
    suspiciousDomains.some((dom) => lower.includes(dom)) ||
    (state.strictLinks && shorteners.some((s) => lower.includes(s)));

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

function runRealtimePreview(value) {
  if (!state.realtimeActive) return;
  const trimmed = (value || "").trim();
  if (!trimmed) {
    rtLiveBanner.className = "rt-live-banner";
    rtLiveBannerText.textContent = "Realtime Guard bevakar SMS, Safari & länkar";
    return;
  }

  const res = analyzeContent(trimmed);
  if (res.level === "danger") {
    rtLiveBanner.className = "rt-live-banner alert-hit";
    rtLiveBannerText.textContent = "Realtime Guard: Bluffsignal upptäckt i texten!";
  } else if (res.level === "warn") {
    rtLiveBanner.className = "rt-live-banner";
    rtLiveBannerText.textContent = "Realtime Guard: Länk upptäckt – granska noga";
  } else {
    rtLiveBanner.className = "rt-live-banner";
    rtLiveBannerText.textContent = "Realtime Guard aktiv – inga direkta varningstecken";
  }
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

document.querySelectorAll(".page-dots .dot").forEach((dot) => {
  dot.addEventListener("click", () => setStatusPage(Number(dot.dataset.page)));
});

["openGuardDetails1", "openGuardDetails2", "openGuardDetails3"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("click", () => switchTab("tab-protection"));
});

document.getElementById("headerShieldBtn").addEventListener("click", () => switchTab("tab-protection"));
document.getElementById("headerAlertsBtn").addEventListener("click", () => switchTab("tab-alerts"));
document.getElementById("openFullRadarBtn").addEventListener("click", () => switchTab("tab-alerts"));

homeRealtimeToggle.addEventListener("change", (e) => {
  state.realtimeActive = e.target.checked;
  syncProtectionUI();
});

protRealtimeToggle.addEventListener("change", (e) => {
  state.realtimeActive = e.target.checked;
  syncProtectionUI();
});

rtStrictLinksToggle.addEventListener("change", (e) => {
  state.strictLinks = e.target.checked;
  runRealtimePreview(quickScanInput.value);
});

rtUrgencyToggle.addEventListener("change", (e) => {
  state.urgencyDetection = e.target.checked;
  runRealtimePreview(quickScanInput.value);
});

quickScanInput.addEventListener("input", (e) => {
  runRealtimePreview(e.target.value);
});

clearScanBtn.addEventListener("click", () => {
  quickScanInput.value = "";
  quickScanResult.className = "result-box hidden";
  runRealtimePreview("");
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
  feedback.textContent = state.realtimeActive
    ? "Realtime Guard är aktivt och täcker SMS-filtrering, Safari-skydd och direkt länkgranskning."
    : "Realtime Guard är pausat – slå på reglaget ovan för att aktivera SMS-, Safari- och länkskydd.";
});

toggleTrialBtn.addEventListener("click", () => {
  state.trialActive = !state.trialActive;
  syncTrialUI();
  trialFeedback.textContent = state.trialActive
    ? "7-dagars gratis provperiod är aktiv (39 kr/mån eller 299 kr/år efter dag 7)."
    : "Provperiod pausad – du använder nu grundläget med Bluffradarn.";
});

// Initiera
setStatusPage(1);
syncProtectionUI();
syncTrialUI();
renderRadar();
