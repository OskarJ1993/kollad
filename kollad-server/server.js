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
