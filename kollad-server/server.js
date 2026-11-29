import express from 'express';
import cors from 'cors';

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const APP_API_KEY = process.env.APP_API_KEY || 'kollad-mobile-secret-2026';

app.use(cors());
app.use(express.json({ limit: '6mb' }));

// Enkel API-nyckelkontroll för mobilapp och webbklient
app.use('/api', (req, res, next) => {
  const clientKey = req.headers['x-app-key'];
  if (APP_API_KEY && clientKey !== APP_API_KEY) {
    return res.status(401).json({ error: 'Ogiltig app-nyckel.' });
  }
  next();
});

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
    title: 'Marketplace: Swish-förskott & falska budlänkar',
    trend: 'Hög',
    region: 'Lokalt & rikstäckande',
    description: 'Köpare vill skicka bud och ber dig klicka på en länk för att ta emot pengar, eller säljare kräver förskott via Swish och blockar dig direkt.',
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
// GEMINI-HJÄLPFUNKTION
// ==========================================
async function callGemini({ prompt, imageBase64 = null }) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY saknas på servern.');
  }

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

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    const msg = data?.error?.message || `Gemini API-fel (${resp.status})`;
    throw new Error(msg);
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(rawText);
}

// ==========================================
// HÄLSOKONTROLL
// ==========================================
app.get('/health', (_req, res) => {
  res.json({ ok: true, model: GEMINI_MODEL });
});

// ==========================================
// 1. KOLLA TEXT / LÄNK / TELEFONNUMMER
// ==========================================
app.post('/api/check', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim().slice(0, 800);
    if (!text) {
      return res.status(400).json({ error: 'Ingen text angiven.' });
    }

    const prompt = `Du är säkerhetsassistent i den svenska anti-bedrägeriappen "Kollad".
Analysera följande SMS, länk, mejl, Swish-meddelande eller telefonnummer ur ett svenskt konsumentperspektiv:
"""
${text}
"""

Svara ENDAST med giltig JSON i exakt detta format:
{
  "riskLevel": "high" | "medium" | "low",
  "riskLabel": "HÖG RISK – BLUFF" | "VARNING – OSÄKERT" | "SER SÄKERT UT",
  "summary": "Kort och tydlig sammanfattning på 1-2 meningar på svenska.",
  "advice": "Konkret handlingsråd på svenska (t.ex. klicka inte, signera aldrig med BankID, swisha inte i förskott)."
}`;

    const ai = await callGemini({ prompt });
    res.json({
      riskLevel: ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'medium',
      riskLabel: ai.riskLabel || 'VARNING – OSÄKERT',
      summary: ai.summary || 'Innehållet bör granskas noggrant.',
      advice: ai.advice || 'Klicka inte på länkar och signera aldrig med BankID på uppmaning.',
      source: 'Kollad AI'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. KOLLA SKÄRMDUMP / FOTO
// ==========================================
app.post('/api/check-image', async (req, res) => {
  try {
    const imageBase64 = String(req.body?.imageBase64 || '');
    if (!imageBase64.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Ogiltig bilddata.' });
    }

    const prompt = `Du är säkerhetsassistent i den svenska appen "Kollad".
Läs av all synlig text, länkar, avsändare, Swish-skärmdumpar eller chattmeddelanden i bilden och bedöm bedrägeririsken i Sverige.

Svara ENDAST med giltig JSON i exakt detta format:
{
  "extractedText": "Kort utdrag av texten i bilden (max 300 tecken).",
  "riskLevel": "high" | "medium" | "low",
  "riskLabel": "HÖG RISK – BLUFF" | "VARNING – OSÄKERT" | "SER SÄKERT UT",
  "summary": "Tydlig bedömning på 1-2 meningar på svenska.",
  "advice": "Konkret råd på svenska (t.ex. kontrollera alltid i din egen bankapp, aldrig utifrån en Swish-skärmdump)."
}`;

    const ai = await callGemini({ prompt, imageBase64 });
    res.json({
      extractedText: ai.extractedText || '',
      riskLevel: ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'medium',
      riskLabel: ai.riskLabel || 'VARNING – OSÄKERT',
      summary: ai.summary || 'Bilden analyserades.',
      advice: ai.advice || 'Var försiktig och verifiera alltid via officiell app eller bank.'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2B. SAFARIVAKT – KOLLA WEBBSIDA / URL
// ==========================================
app.post('/api/check-url', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim().slice(0, 500);
    const host = String(req.body?.host || '').trim().slice(0, 200);
    const title = String(req.body?.title || '').trim().slice(0, 150);
    const snippet = String(req.body?.snippet || '').trim().slice(0, 600);

    if (!url && !host) {
      return res.status(400).json({ error: 'Ingen URL angiven.' });
    }

    const prompt = `Du är säkerhetsassistent i den svenska anti-bedrägeriappen "Kollad" (Safarivakten).
Bedöm om följande webbsida i Safari är ett bedrägeri, nätfiske (phishing), falsk betalnings-/fraktsida eller falsk BankID-/Swish-inloggning riktad mot svenska användare:

Domän: ${host}
Fullständig URL: ${url}
Sidtitel: ${title}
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

    const ai = await callGemini({ prompt });
    res.json({
      riskLevel: ['high', 'medium', 'low'].includes(ai.riskLevel) ? ai.riskLevel : 'medium',
      riskLabel: ai.riskLabel || 'VARNING – OSÄKERT',
      summary: ai.summary || `Sidan (${host}) liknar ett känt bedrägeri. Lämna inte ut kortuppgifter eller BankID.`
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
    return res.json({
      items: radarCache.items,
      updatedAt: radarCache.updatedAt
    });
  }

  try {
    const prompt = `Lista de 5 mest aktuella och vanliga bedrägerimetoderna som drabbar privatpersoner i Sverige just nu (t.ex. falska bank-/polissamtal med BankID, paket-/tull-SMS, Marketplace/Swish-förskott, falska inkassokrav, "hej mamma/pappa"-SMS).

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
    // Behåll cachad eller baslista om Gemini-anropet misslyckas
  }

  res.json({
    items: radarCache.items,
    updatedAt: radarCache.updatedAt
  });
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
        {
          headers: {
            'hibp-api-key': hibpKey,
            'user-agent': 'KolladApp-Sweden'
          }
        }
      );
      if (resp.status === 404) {
        return res.json({ breached: false, count: 0 });
      }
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
// 5. FAMILJEGRUPP (ENKEL IN-MEMORY STORE)
// ==========================================
const familyGroups = new Map();

app.post('/api/group/event', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const sender = String(req.body?.sender || 'Anhörig').trim().slice(0, 40);
  const snippet = String(req.body?.snippet || '').trim().slice(0, 250);
  const summary = String(req.body?.summary || '').trim().slice(0, 200);

  if (!code) {
    return res.status(400).json({ error: 'Gruppkod saknas.' });
  }

  const events = familyGroups.get(code) || [];
  events.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender,
    snippet,
    summary,
    time: new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }),
    reply: null
  });
  familyGroups.set(code, events.slice(0, 30));
  res.json({ ok: true });
});

app.get('/api/group/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  res.json({ events: familyGroups.get(code) || [] });
});

app.post('/api/group/reply', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const eventId = String(req.body?.eventId || '');
  const verdict = req.body?.verdict === 'safe' ? 'safe' : 'scam';
  const by = String(req.body?.by || 'Anhörig').trim().slice(0, 40);
  const text = String(req.body?.text || '').trim().slice(0, 120);

  const events = familyGroups.get(code) || [];
  const target = events.find((e) => e.id === eventId);
  if (!target) {
    return res.status(404).json({ error: 'Hittade inte frågan.' });
  }

  target.reply = { verdict, by, text };
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Kollad server körs på port ${PORT} med modell ${GEMINI_MODEL}`);
});
