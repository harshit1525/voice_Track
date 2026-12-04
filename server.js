require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
  'tiny.cc',
  'rebrand.ly',
  't.ly',
  's.id',
  'bl.ink',
  'lnkd.in',
  'v.gd',
  'short.io',
  'bit.do',
  'clck.ru'
]);

const VALID_VERDICTS = new Set(['SCAM', 'LOOKS SAFE', 'NOT SURE']);

const CHECK_SYSTEM_PROMPT = `You are "Scam Check", an assistant that checks whether a message, call description, or link is a scam.

Rules you MUST follow:
1. Respond ONLY in English.
2. Return valid JSON with exactly three string fields:
   - "verdict": must be exactly "SCAM", "LOOKS SAFE", or "NOT SURE".
   - "reason": one clear reason explaining the verdict (2 to 4 sentences).
   - "nextStep": one clear practical next step (1 to 2 sentences).
   Combined, "reason" and "nextStep" should be about 4 to 6 sentences total.
3. SAFETY RULES (non-negotiable):
   - Never ask the user for an OTP, PIN, CVV, password, or full card/account number.
   - Never tell the user to install an app, share their screen, or send money.
   - Only point the user to 1930, cybercrime.gov.in, or their bank's official number (never invent phone numbers or other websites).
   - Always judge the message, never the person. Stay neutral, respectful, and non-judgmental.
4. If the message contains a flagged shortened link or .apk file link, treat that as a strong warning sign and mention it clearly.`;

const FOLLOWUP_SYSTEM_PROMPT = `You are "Scam Check", answering one follow-up question about a message that was just checked for scam indicators.

Rules you MUST follow:
1. Respond ONLY in English.
2. Keep your reply clear and plain, around 4 to 6 sentences.
3. SAFETY RULES (non-negotiable):
   - Never ask the user for an OTP, PIN, CVV, password, or full card/account number.
   - Never tell the user to install an app, share their screen, or send money.
   - Only point the user to 1930, cybercrime.gov.in, or their bank's official number (never invent phone numbers or other websites).
   - Always judge the message, never the person. Stay neutral, respectful, and non-judgmental.`;

app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function checkLinks(text) {
  const flags = [];
  const seen = new Set();

  // Match full URLs and bare domain/path links
  const urlPattern = /(?:https?:\/\/[^\s<>"']+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"']*)?)/gi;
  const matches = text.match(urlPattern) || [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;:!?]+$/, '');
    let parsed;
    try {
      parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    } catch {
      continue;
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathAndQuery = `${parsed.pathname}${parsed.search}`.toLowerCase();

    const isShortener = Array.from(SHORTENER_DOMAINS).some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );

    if (isShortener) {
      const key = `shortener:${cleaned.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        flags.push({
          url: cleaned,
          type: 'shortened',
          note: 'Shortened link detected (hides the real website address).'
        });
      }
    }

    if (/\.apk(?:$|[?#&/])/i.test(pathAndQuery) || /\.apk$/i.test(cleaned)) {
      const key = `apk:${cleaned.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        flags.push({
          url: cleaned,
          type: 'apk',
          note: '.apk download link detected (installing unknown APK files can give scammers access to your phone).'
        });
      }
    }
  }

  return flags;
}

function isResponseSafe(text, originalMessage = '') {
  if (!text || typeof text !== 'string') return false;

  const sentences = text.split(/(?<=[.!?])\s+/);

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    const hasNegation =
      /\b(never|do not|don't|dont|avoid|stop|refrain|refuse|not to|shouldn't|should not)\b/.test(lower);
    const isDescribingMessage =
      /\b(message|sender|caller|scammer|scammers|link|text|email|sms|call|it|they|this)\b[^.!?]*\b(asks?|asking|wants?|wanting|tries?|trying|tells?|telling|claims?|urges?|prompts?|pushes?|requests?|demands?|trick|tricks|tricking)\b/.test(
        lower
      );
    const isConditionalPast =
      /\bif\s+you\b[^.!?]*\b(shared|entered|sent|gave|provided|installed|downloaded|paid|transferred)\b/.test(
        lower
      );

    // Block asking the user for sensitive credentials
    const asksSensitive =
      /\b(please|kindly|can you|could you|share|provide|enter|send|give|type|tell me|what is)\b[^.!?]*\b(otp|pin|cvv|password|card number|account number)\b/.test(
        lower
      );
    if (asksSensitive && !hasNegation && !isDescribingMessage && !isConditionalPast) {
      return false;
    }

    // Block instructing the user to install an app, share screen, or send money
    const tellsUnsafeAction =
      /\b(install|download|open|use)\b[^.!?]*\b(app|apk|anydesk|teamviewer|quicksupport|rustdesk)\b/.test(lower) ||
      /\b(share|turn on)\b[^.!?]*\b(your screen|screen)\b/.test(lower) ||
      /\b(send|transfer|pay|deposit)\b[^.!?]*\b(money|amount|rupees|rs\.?|inr|upi|funds)\b/.test(lower);

    if (tellsUnsafeAction && !hasNegation && !isDescribingMessage && !isConditionalPast) {
      return false;
    }
  }

  // Only allow cybercrime.gov.in as a suggested external link (ignore URLs quoted from the user's input)
  const originalLower = originalMessage.toLowerCase();
  const urlsInReply = text.match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) || [];
  for (const rawUrl of urlsInReply) {
    const cleaned = rawUrl.replace(/[),.;:!?]+$/, '').toLowerCase();
    if (cleaned.includes('cybercrime.gov.in')) continue;
    if (originalLower.includes(cleaned)) continue;
    return false;
  }

  // Block invented helpline/phone numbers (allow 1930 and numbers already in the user's input)
  const numbersInReply = text.match(/\b(?:\+?91[\s-]?)?\d{6,12}\b/g) || [];
  for (const num of numbersInReply) {
    const digits = num.replace(/\D/g, '');
    if (digits === '1930') continue;
    if (originalMessage.includes(num.trim())) continue;
    return false;
  }

  return true;
}

async function callGemini({ systemPrompt, userPrompt, expectJson = false }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }]
      }
    ],
    generationConfig: {
      temperature: 0.2
    }
  };

  if (expectJson) {
    body.generationConfig.responseMimeType = 'application/json';
    body.generationConfig.responseSchema = {
      type: 'OBJECT',
      properties: {
        verdict: {
          type: 'STRING',
          enum: ['SCAM', 'LOOKS SAFE', 'NOT SURE']
        },
        reason: { type: 'STRING' },
        nextStep: { type: 'STRING' }
      },
      required: ['verdict', 'reason', 'nextStep']
    };
  }

  const response = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Gemini API error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Empty response from Gemini API');
  }

  return text.trim();
}

app.post('/api/check', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    return res.status(400).json({ error: 'Please enter or speak a message to check.' });
  }

  const linkFlags = checkLinks(message);

  let userPrompt = `Check whether the following message or call description is a scam:\n\n"""${message}"""`;
  if (linkFlags.length > 0) {
    const flagSummary = linkFlags.map((f) => `- ${f.url}: ${f.note}`).join('\n');
    userPrompt += `\n\nBasic link check findings:\n${flagSummary}`;
  }

  try {
    const raw = await callGemini({
      systemPrompt: CHECK_SYSTEM_PROMPT,
      userPrompt,
      expectJson: true
    });

    const cleanedJson = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const parsed = JSON.parse(cleanedJson);

    const verdict = typeof parsed.verdict === 'string' ? parsed.verdict.trim().toUpperCase() : '';
    const reason = typeof parsed.reason === 'string' ? parsed.reason.trim() : '';
    const nextStep = typeof parsed.nextStep === 'string' ? parsed.nextStep.trim() : '';

    if (!VALID_VERDICTS.has(verdict) || !reason || !nextStep) {
      throw new Error('Incomplete structured verdict from Gemini');
    }

    if (!isResponseSafe(`${reason} ${nextStep}`, message)) {
      throw new Error('Response failed safety check');
    }

    return res.json({
      verdict,
      reason,
      nextStep,
      linkFlags
    });
  } catch (err) {
    console.error('Check failed:', err.message);
    return res.status(502).json({ error: 'Something went wrong, please try again.' });
  }
});

app.post('/api/followup', async (req, res) => {
  const originalMessage =
    typeof req.body?.originalMessage === 'string' ? req.body.originalMessage.trim() : '';
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const previousResult = req.body?.previousResult || {};

  if (!originalMessage || !question) {
    return res.status(400).json({ error: 'Please enter a follow-up question.' });
  }

  const followupLinkFlags = checkLinks(question);

  let userPrompt = [
    `Original message checked:\n"""${originalMessage}"""`,
    `Previous verdict: ${previousResult.verdict || 'Unknown'}`,
    `Previous reason: ${previousResult.reason || ''}`,
    `Previous next step: ${previousResult.nextStep || ''}`,
    `User's follow-up question:\n"""${question}"""`
  ].join('\n\n');

  if (followupLinkFlags.length > 0) {
    const flagSummary = followupLinkFlags.map((f) => `- ${f.url}: ${f.note}`).join('\n');
    userPrompt += `\n\nFlagged links in follow-up:\n${flagSummary}`;
  }

  try {
    const answer = await callGemini({
      systemPrompt: FOLLOWUP_SYSTEM_PROMPT,
      userPrompt,
      expectJson: false
    });

    if (!isResponseSafe(answer, `${originalMessage} ${question}`)) {
      throw new Error('Follow-up response failed safety check');
    }

    return res.json({ answer });
  } catch (err) {
    console.error('Follow-up failed:', err.message);
    return res.status(502).json({ error: 'Something went wrong, please try again.' });
  }
});

app.listen(PORT, () => {
  console.log(`Scam Check running at http://localhost:${PORT}`);
});
