import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const APP_API_KEY = process.env.APP_API_KEY || 'kollad-mobile-secret-2026';

app.use(cors());
app.use(express.json({ limit: '8mb' }));

// ==========================================
// ENKEL RATE LIMITER & APP-NYCKEL
// ==========================================
const rateBuckets = new Map();
app.use('/api', (req, res, next) => {
  const clientKey = req.headers['x-app-key'];
  if (APP_API_KEY && clientKey !== APP_API_KEY) {
    return res.status(401).json({ error: 'Ogiltig app-nyckel.' });
  }

  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip) || { count: 0, resetAt: now + 60_000 };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + 60_000;
  }
  bucket.count += 1;
  rateBuckets.set(ip, bucket);

  if (bucket.count > 45) {
    return res.status(429).json({ error: 'För många förfrågningar. Vänta en minut och försök igen.' });
  }
  next();
});

// ==========================================
// PERSISTENT FAMILJELAGRING (FIL-BACKUP)
// ==========================================
const DATA_FILE = path.join(process.cwd(), 'kollad-groups.json');
const familyGroups = new Map();

try {
  if (fs.existsSync(DATA_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    Object.entries(parsed).forEach(([k, v]) => familyGroups.set(k, v));
  }
} catch {
  // Ignorera läsfel vid första start
}

function saveGroupsToDisk() {
  try {
    const obj = Object.fromEntries(familyGroups.entries());
    fs.writeFileSync(DATA_FILE, JSON.stringify(obj), 'utf8');
  } catch {
    // Ignorera på read-only filsystem
  }
}

function pushFamilyAlert({ code, sender = 'Anhörig', snippet = '', summary = '', severity = 'high' }) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return;
  const events = familyGroups.get(cleanCode) || [];
  events.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: String(sender).slice(0, 40),
    snippet: String(snippet).slice(0, 250),
    summary: String(summary).slice(0, 220),
    severity,
    time: new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }),
    reply: null
  });
  familyGroups.set(cleanCode, events.slice(0, 40));
  saveGroupsToDisk();
}

// ==========================================
// SVENSKA BANKERS SPÄRRNUMMER & AKUTGUIDE
// ==========================================
const SWEDISH_EMERGENCY_CONTACTS = [
  { name: 'Spärra BankID (Dygnet runt)', phone: '08-411 81 00', note: 'Välj alternativet för att spärra BankID omedelbart.' },
  { name: 'Swedbank & Sparbankerna', phone: '08-411 10 11', note: 'Spärra kort, konto och internetbank.' },
  { name: 'Nordea', phone: '08-402 57 10', note: 'Spärrservice öppet 24/7.' },
  { name: 'SEB', phone: '0774-24 24 24', note: 'Spärra kort och BankID.' },
  { name: 'Handelsbanken', phone: '08-411 21 22', note: 'Spärrservice dygnet runt.' },
  { name: 'Länsförsäkringar Bank', phone: '08-588 400 00', note: 'Spärra kort och digitala tjänster.' },
  { name: 'ICA Banken', phone: '033-47 47 90', note: 'Spärrservice för kort och konto.' },
  { name: 'Polisen (Pågående brott / Akut)', phone: '112', note: 'Ring 114 14 om faran är över för anmälan.' }
];

// ==========================================
// BASLISTA ÖVER SVENSKA BLUFFMÖNSTER (RADAR)
// ==========================================
const BASE_SWEDISH_RADAR = [
  {
    title: 'Falska bank- & polissamtal med BankID',
    trend: 'Mycket hög',
    region: 'Hela Sverige',
    description: 'Bedragare ringer upp från svenska mobilnummer, utger sig för att vara bank, polis eller Klarna och ber dig öppna BankID för att stoppa ett lån eller köp.',
    sample: 'Hej, vi ringer från bankens säkerhetsavdelning. Öppna BankID nu för att stoppa ett lån på 45 000 kr.'
  },
  {
    title: 'Paket- & tull-SMS med betalningslänk',
    trend: 'Hög',
    region: 'Hela Sverige',
    description: 'SMS som ser ut att komma från PostNord, DHL eller Tullverket och kräver 19–39 kr i frakt eller tullavgift via länk.',
    sample: 'PostNord: Ditt paket har pausats pga obetald avgift (19 kr). Bekräfta inom 24h på postnord-leverans-se.info'
  },
  {
    title: 'Marketplace: Falska Swish-skärmdumpar & budlänkar',
    trend: 'Hög',
    region: 'Lokalt & rikstäckande',
    description: 'Köpare visar fejkade Swish-kvitton på plats eller skickar falska PostNord-budlänkar där du ombeds fylla i kortuppgifter.',
    sample: 'Hej! Jag bokar PostNord-bud som hämtar varan. Klicka på länken och fyll i ditt kort för att ta emot betalningen.'
  },
  {
    title: 'Falska inkasso- och fakturakrav',
    trend: 'Ökande',
    region: 'Hela Sverige',
    description: 'SMS och mejl om påstådda obetalda skulder som hotar med Kronofogden samma dag om du inte klickar och betalar.',
    sample: 'VIKTIGT: Obetald faktura överlämnas till Kronofogden idag kl 16:00. Betala direkt på inkasso-direkt-betala.se'
  },
  {
    title: '"Hej mamma/pappa"-SMS från nytt nummer',
    trend: 'Aktiv',
    region: 'Hela Sverige',
    description: 'Bedragare utger sig för att vara ditt barn med trasig telefon och ber om snabb Swish-hjälp för att betala en räkning.',
    sample: 'Hej mamma, min telefon gick sönder så jag lånar ett tillfälligt nummer. Kan du swisha 3 400 kr för en räkning som måste betalas nu?'
  }
];

let radarCache = {
  items: BASE_SWEDISH_RADAR,
  updatedAt: new Date().toLocaleDateString('sv-SE'),
  expiresAt: 0
};

// ==========================================
// GEMINI-HJÄLPFUNKTION (MED WEBBSÖKNING)
// ==========================================
async function runGeminiRequest({ prompt, imageBase64 = null, useWebSearch = false }) {
  const parts = [{ text: prompt }];
  if (imageBase64) {
    const match = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      parts.push({
        inline_data: {
          mime_type: match[1],
          data: match[2]
        }
      });
    }
  }

  const body = {
    contents: [{ parts }],
    generationConfig: {
      temperature: 0.15
    }
  };

  if (useWebSearch) {
    body.tools = [{ google_search: {} }];
  } else {
    body.generationConfig.responseMimeType = 'application/json';
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini API-fel (${resp.status})`);
  }

  const rawText = data?.candidates?.[0]?.content?.parts
    ?.map(p => p.text || '')
    .join('\n')
    .trim() || '{}';

  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Kunde inte tolka AI-svaret.');
  }
  return JSON.parse(jsonMatch[0]);
}

async function callGemini({ prompt, imageBase64 = null, useWebSearch = false }) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY saknas på servern.');
  }

  if (!useWebSearch) {
    return runGeminiRequest({ prompt, imageBase64, useWebSearch: false });
  }

  try {
    return await runGeminiRequest({ prompt, imageBase64, useWebSearch: true });
  } catch {
    return runGeminiRequest({ prompt, imageBase64, useWebSearch: false });
  }
}

// ==========================================
// HÄLSOKONTROLL & AKUTKONTAKTER
// ==========================================
app.get('/health', (_req, res) => {
  res.json({ ok: true, model: GEMINI_MODEL });
});

app.get('/api/emergency-contacts', (_req, res) => {
  res.json({ contacts: SWEDISH_EMERGENCY_CONTACTS });
});

// ==========================================
// 1. KOLLA TEXT / LÄNK / TELEFONNUMMER + SAMTALSVAKT
// ==========================================
app.post('/api/check', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim().slice(0, 1000);
    const inActiveCall = Boolean(req.body?.inActiveCall);
    const familyCode = String(req.body?.familyCode || '').trim().toUpperCase();
    const memberName = String(req.body?.memberName || 'Anhörig').trim().slice(0, 40);

    if (!text) {
      return res.status(400).json({ error: 'Ingen text angiven.' });
    }

    const mentionsSensitiveAction = /(bankid|swish|kortnummer|cvv|kod|dosa|överför|logga in|signera|legitimera|bank|polis|kronofogden|klarna)/i.test(text);
    if (inActiveCall && mentionsSensitiveAction) {
      const result = {
        riskLevel: 'high',
        riskLabel: 'STOPP – PÅGÅENDE SAMTALSBEDRÄGERI',
        summary: 'Du pratar i telefon samtidigt som du uppmanas till en ekonomisk åtgärd eller BankID-inloggning. Varken banken, polisen eller myndigheter ber dig någonsin göra detta under ett samtal.',
        advice: 'Lägg på luren OMEDELBART. Öppna inte BankID och lämna inga koder. Ring själv upp din banks officiella nummer om du är osäker.',
        source: 'Kollad Samtalsvakt'
      };
      if (familyCode) {
        pushFamilyAlert({
          code: familyCode,
          sender: memberName,
          snippet: `[Under samtal] ${text}`,
          summary: result.summary
        });
      }
      return res.json(result);
    }

    const prompt = `Du är säkerhetsassistent i den svenska anti-bedrägeriappen "Kollad".
Granska följande telefonnummer, Swish-nummer, länk, SMS eller chattmeddelande ur ett svenskt konsumentperspektiv.
Använd webbsökning för att kontrollera om telefonnumret, Swish-numret, länken eller avsändaren förekommer i varningar, bluffrapporter, omdömen eller negativa sammanhang på internet (t.ex. bluffvarningar, omdömessajter, forum eller bedrägerirapporter).
Pågående telefonsamtal: ${inActiveCall ? 'JA (MYCKET HÖG RISK FÖR VISHING)' : 'NEJ'}.

Innehåll att granska:
"""
${text}
"""

Regler för bedömning:
- Om du hittar konkreta rapporter om bedrägeri, spam, aggressiv telefonförsäljning eller bluffkopplingar på nätet, eller om texten innehåller tydliga bedrägerimönster (t.ex. förskotts-Swish utan att ses, falska budlänkar, BankID-uppmaningar): sätt "riskLevel": "high" (eller "medium" vid mildare spam/osäkerhet) och förklara vad som hittades.
- Om du INTE hittar några negativa rapporter eller varningssignaler på internet och texten i övrigt saknar bluffmönster: sätt "riskLevel": "low" och "riskLabel": "INGA NEGATIVA TRÄFFAR". Skriv i "summary" att inga varningar eller negativa omnämnanden hittades vid sökning, och påminn ALLTID i "advice" om att ett nummer eller en avsändare utan varningar ändå kan användas vid bedrägeri (t.ex. nyregistrerade kontantkort eller nummerkapning/spoofing) – swisha aldrig i förskott utan trygghet och lämna aldrig ut BankID.

Svara ENDAST med giltig JSON i exakt detta format:
{
  "riskLevel": "high" | "medium" | "low",
  "riskLabel": "HÖG RISK – BLUFF" | "VARNING – OSÄKERT" | "INGA NEGATIVA TRÄFFAR",
  "summary": "Kort och tydlig sammanfattning på 1-2 meningar på svenska.",
  "advice": "Konkret handlingsråd på svenska."
}`;

    const ai = await callGemini({ prompt, useWebSearch: true });
    const riskLevel = ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'low';
    const result = {
      riskLevel,
      riskLabel: ai.riskLabel || (riskLevel === 'low' ? 'INGA NEGATIVA TRÄFFAR' : 'VARNING – OSÄKERT'),
      summary: ai.summary || 'Inga negativa rapporter hittades vid sökning.',
      advice: ai.advice || 'Att inga varningar hittats garanterar inte att det är säkert – swisha aldrig i förskott utan trygghet och lämna aldrig ut BankID.',
      source: 'Kollad AI'
    };

    if (familyCode && riskLevel === 'high') {
      pushFamilyAlert({
        code: familyCode,
        sender: memberName,
        snippet: text,
        summary: result.summary
      });
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. KOLLA SKÄRMDUMP / SWISH-KVITTO / FOTO
// ==========================================
app.post('/api/check-image', async (req, res) => {
  try {
    const imageBase64 = String(req.body?.imageBase64 || '');
    const familyCode = String(req.body?.familyCode || '').trim().toUpperCase();
    const memberName = String(req.body?.memberName || 'Anhörig').trim().slice(0, 40);

    if (!imageBase64.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Ogiltig bilddata.' });
    }

    const prompt = `Du är säkerhetsassistent i den svenska appen "Kollad".
Granska bilden noggrant. Det kan vara:
1) En skärmdump av ett SMS, mejl, chatt (Blocket/Marketplace) eller webbsida.
2) En bild/skärmdump av en Swish-betalning (kontrollera tecken på manipulerad/falsk Swish-app som ojämna typsnitt, felaktig statusrad, konstigt beloppsformat eller avvikande layout – och påminn ALLTID om att en skärmdump aldrig bevisar en betalning).

Svara ENDAST med giltig JSON i exakt detta format:
{
  "extractedText": "Kort utdrag av texten i bilden (max 300 tecken).",
  "isSwishReceipt": true | false,
  "riskLevel": "high" | "medium" | "low",
  "riskLabel": "HÖG RISK – BLUFF" | "VARNING – OSÄKERT" | "SER SÄKERT UT",
  "summary": "Tydlig bedömning på 1-2 meningar på svenska.",
  "advice": "Konkret råd på svenska (om Swish: lämna ALDRIG ifrån dig varan förrän pengarna syns i din EGEN bank- eller Swish-app)."
}`;

    const ai = await callGemini({ prompt, imageBase64 });
    const riskLevel = ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'medium';
    const result = {
      extractedText: ai.extractedText || '',
      isSwishReceipt: Boolean(ai.isSwishReceipt),
      riskLevel,
      riskLabel: ai.riskLabel || 'VARNING – OSÄKERT',
      summary: ai.summary || 'Bilden analyserades.',
      advice: ai.advice || 'Kontrollera alltid i din egen bankapp och lita aldrig enbart på en skärmdump.'
    };

    if (familyCode && riskLevel === 'high') {
      pushFamilyAlert({
        code: familyCode,
        sender: memberName,
        snippet: `[Bild/Skärmdump] ${result.extractedText || 'Misstänkt skärmdump'}`,
        summary: result.summary
      });
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2B. SAFARIVAKT / WEBBSKYDD – KOLLA URL + DOM-SIGNALER
// ==========================================
app.post('/api/check-url', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim().slice(0, 500);
    const host = String(req.body?.host || '').trim().slice(0, 200);
    const title = String(req.body?.title || '').trim().slice(0, 150);
    const snippet = String(req.body?.snippet || '').trim().slice(0, 700);
    const signals = req.body?.signals || {};
    const familyCode = String(req.body?.familyCode || '').trim().toUpperCase();
    const memberName = String(req.body?.memberName || 'Anhörig').trim().slice(0, 40);

    if (!url && !host) {
      return res.status(400).json({ error: 'Ingen URL angiven.' });
    }

    const prompt = `Du är säkerhetsassistent i den svenska anti-bedrägeriappen "Kollad" (Webbskydd).
Bedöm om följande webbsida är ett bedrägeri, nätfiske (phishing), falsk paket-/betalningssida eller falsk BankID-/Swish-inloggning riktad mot svenska användare:

Domän: ${host}
Fullständig URL: ${url}
Sidtitel: ${title}
Tekniska signaler från sidan: ${JSON.stringify(signals)}
Utdrag från sidan:
"""
${snippet}
"""

Svara ENDAST med giltig JSON i exakt detta format:
{
  "riskLevel": "high" | "medium" | "low",
  "riskLabel": "HÖG RISK – BLUFF" | "VARNING – OSÄKERT" | "SER SÄKERT UT",
  "summary": "Kort och tydlig varning på 1-2 meningar på svenska."
}`;

    const ai = await callGemini({ prompt, useWebSearch: true });
    const riskLevel = ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'medium';
    const summary = ai.summary || `Sidan (${host}) liknar ett känt bedrägeri. Lämna inte ut kortuppgifter eller BankID.`;

    if (familyCode && riskLevel === 'high') {
      pushFamilyAlert({
        code: familyCode,
        sender: memberName,
        snippet: `[Webbläsare] ${host}`,
        summary
      });
    }

    res.json({
      riskLevel,
      riskLabel: ai.riskLabel || 'VARNING – OSÄKERT',
      summary
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. BLUFF-RADAR (SVERIGE JUST NU + CACHE)
// ==========================================
app.get('/api/radar', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const now = Date.now();

  if (!forceRefresh && radarCache.expiresAt > now && radarCache.items.length) {
    return res.json({ items: radarCache.items, updatedAt: radarCache.updatedAt });
  }

  try {
    const prompt = `Lista de 5 mest aktuella och vanliga bedrägerimetoderna som drabbar privatpersoner i Sverige just nu.
Svara ENDAST med giltig JSON i exakt detta format:
{
  "items": [
    {
      "title": "Kort tydlig rubrik på svenska",
      "trend": "Mycket hög" | "Hög" | "Ökande" | "Aktiv",
      "region": "Hela Sverige" | "Lokalt & rikstäckande",
      "description": "Kort förklaring på 1-2 meningar om hur bluffen går till.",
      "sample": "Ett realistiskt exempel-SMS eller meddelande som användaren kan testa i appens skanner."
    }
  ]
}`;

    const ai = await callGemini({ prompt });
    if (Array.isArray(ai.items) && ai.items.length >= 3) {
      radarCache = {
        items: ai.items.slice(0, 6),
        updatedAt: new Date().toLocaleDateString('sv-SE'),
        expiresAt: now + 12 * 60 * 60 * 1000
      };
    }
  } catch {
    // Behåll cache/baslista
  }

  res.json({ items: radarCache.items, updatedAt: radarCache.updatedAt });
});

// ==========================================
// 3B. BLUFFNUMMER FÖR CALLKIT (GET /api/scam-numbers)
// ==========================================
let scamNumbersCache = {
  numbers: [],
  updatedAt: null,
  expiresAt: 0
};

function normalizeScamPhoneNumber(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('0')) {
    digits = '46' + digits.slice(1);
  }
  return /^\d{7,15}$/.test(digits) ? digits : null;
}

app.get('/api/scam-numbers', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const now = Date.now();

  if (!forceRefresh && scamNumbersCache.expiresAt > now && scamNumbersCache.numbers.length > 0) {
    return res.json({
      cached: true,
      updatedAt: scamNumbersCache.updatedAt,
      count: scamNumbersCache.numbers.length,
      numbers: scamNumbersCache.numbers
    });
  }

  try {
    const prompt = `Sök på webben efter aktuella rapporterade bluffnummer, bedrägerinummer eller ökända falska bank-/polis-/supportnummer i Sverige.
Returnera ENDAST giltig JSON i exakt detta format:
{
  "numbers": ["46701234567"]
}
Regler:
- Endast faktiska nummer med siffror (gärna svenskt format med 46 utan +).
- Inga påhittade nummer. Om inga säkra nummer hittas, returnera {"numbers": []}.`;

    const ai = await callGemini({ prompt, useWebSearch: true });
    const rawNumbers = Array.isArray(ai.numbers) ? ai.numbers : [];
    const normalized = Array.from(
      new Set(rawNumbers.map(normalizeScamPhoneNumber).filter(Boolean))
    );

    scamNumbersCache = {
      numbers: normalized,
      updatedAt: new Date().toISOString(),
      expiresAt: now + 6 * 60 * 60 * 1000 // Cacha i 6 timmar
    };

    return res.json({
      cached: false,
      updatedAt: scamNumbersCache.updatedAt,
      count: normalized.length,
      numbers: normalized
    });
  } catch (err) {
    if (scamNumbersCache.numbers.length > 0) {
      return res.json({
        cached: true,
        stale: true,
        updatedAt: scamNumbersCache.updatedAt,
        count: scamNumbersCache.numbers.length,
        numbers: scamNumbersCache.numbers
      });
    }
    return res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. DATALÄCKAGEKOLL (E-POST)
// ==========================================
app.post('/api/check-email', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Ogiltig e-postadress.' });
  }

  const hibpKey = process.env.HIBP_API_KEY || '';
  if (hibpKey) {
    try {
      const resp = await fetch(
        `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=true`,
        { headers: { 'hibp-api-key': hibpKey, 'user-agent': 'KolladApp-Sweden' } }
      );
      if (resp.status === 404) return res.json({ breached: false, count: 0 });
      if (resp.ok) {
        const breaches = await resp.json();
        return res.json({ breached: true, count: Array.isArray(breaches) ? breaches.length : 1 });
      }
    } catch {
      // Faller vidare nedan
    }
  }

  res.json({ breached: false, count: 0 });
});

// ==========================================
// 5. FAMILJEGRUPP (FAMILJESKÖLDEN)
// ==========================================
app.post('/api/group/event', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Gruppkod saknas.' });

  pushFamilyAlert({
    code,
    sender: req.body?.sender || 'Anhörig',
    snippet: req.body?.snippet || '',
    summary: req.body?.summary || ''
  });
  res.json({ ok: true });
});

app.get('/api/group/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  res.json({ events: familyGroups.get(code) || [] });
});

app.delete('/api/group/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Gruppkod saknas.' });
  familyGroups.delete(code);
  saveGroupsToDisk();
  res.json({ ok: true });
});

app.post('/api/group/reply', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const eventId = String(req.body?.eventId || '');
  const verdict = req.body?.verdict === 'safe' ? 'safe' : 'scam';
  const by = String(req.body?.by || 'Anhörig').trim().slice(0, 40);
  const text = String(req.body?.text || '').trim().slice(0, 120);

  const events = familyGroups.get(code) || [];
  const target = events.find((e) => e.id === eventId);
  if (!target) return res.status(404).json({ error: 'Hittade inte frågan.' });

  target.reply = { verdict, by, text };
  saveGroupsToDisk();
  res.json({ ok: true });
});

// ==========================================
// 6. GENERERA BEVISUNDERLAG FÖR BANK & FÖRSÄKRING
// ==========================================
app.post('/api/incident-report', (req, res) => {
  const {
    victimName = 'Ej angivet',
    incidentType = 'Misstänkt bedrägeri',
    inputContent = '',
    riskLabel = '',
    summary = '',
    advice = '',
    timestamp = new Date().toLocaleString('sv-SE')
  } = req.body || {};

  const safe = (s) => String(s || '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

  const html = `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<title>Kollad – Incidens- & Bevisunderlag</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #111; max-width: 720px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  .header { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: baseline; }
  .badge { background: #dc2626; color: #fff; padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 13px; }
  .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 12px 0; white-space: pre-wrap; word-break: break-word; }
  h2 { font-size: 16px; margin-top: 22px; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
  .footer { margin-top: 36px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
</style>
</head>
<body>
  <div class="header">
    <div><strong>KOLLAD SÄKERHETSRAPPORT</strong><br><small>Underlag för bank, polis och försäkringsbolag</small></div>
    <span class="badge">${safe(riskLabel || 'INCIDENT')}</span>
  </div>
  <p><strong>Tidpunkt för analys:</strong> ${safe(timestamp)}<br>
  <strong>Anmälare / Användare:</strong> ${safe(victimName)}<br>
  <strong>Kategori:</strong> ${safe(incidentType)}</p>

  <h2>1. Sparat bevismaterial (SMS / Länk / Meddelande)</h2>
  <div class="box">${safe(inputContent)}</div>

  <h2>2. Teknisk bedömning</h2>
  <div class="box">${safe(summary)}</div>

  <h2>3. Rekommenderade åtgärder</h2>
  <div class="box">${safe(advice)}</div>

  <div class="footer">Genererad av Kollad Anti-Bedrägeri. Spara som PDF via webbläsarens utskriftsmeny (Dela → Skriv ut → Spara som PDF).</div>
</body>
</html>`;

  res.json({ html });
});

app.listen(PORT, () => {
  console.log(`Kollad server körs på port ${PORT} med modell ${GEMINI_MODEL}`);
});
