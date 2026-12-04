
# Scam Check

A simple first-draft mobile-friendly web app for the **EnfoldAI Voice Track** (Part A: *"Is this a scam?"*).

## What it does

Scam Check lets you paste a suspicious SMS, WhatsApp message, link, or call description — or speak it in English using your microphone — and sends it to the Gemini API (`gemini-2.5-flash`) through a lightweight Node.js/Express backend. It returns a coloured verdict card (`SCAM`, `LOOKS SAFE`, or `NOT SURE`) with a clear reason and next step, flags basic risky links, and supports one follow-up question per check.

### Built-in safety rules

Enforced in the system prompt and checked server-side:
- Never asks for an OTP, PIN, CVV, password, or full card/account number.
- Never tells you to install an app, share your screen, or send money.
- Only points to **1930**, **cybercrime.gov.in**, or your bank's official number.
- Judges the message, never the person.

## Features (Part A)

- **Text & Voice Input**: Paste messages, links, or call details, or use English (`en-IN`) voice input via the browser's `SpeechRecognition` API (tap to start, shows `Listening…`).
- **Coloured Verdict Card**: Red `SCAM`, green `LOOKS SAFE`, or amber `NOT SURE`, with one reason and one practical next step.
- **Basic Link Check**: Flags shortened URLs (such as `bit.ly`, `tinyurl.com`, `rb.gy`, `t.co`, `goo.gl`) and `.apk` download links.
- **Follow-Up Question**: Allows one follow-up question per checked message.
- **Hindi/English Toggle**: Switches the heading and button labels between English and Hindi.

## Tech Stack

- **Backend**: Node.js (v18+), Express, `dotenv`
- **AI**: Google Gemini API (`gemini-2.5-flash`)
- **Frontend**: Vanilla HTML/CSS/JS, Web Speech API (`SpeechRecognition`)

## Project Structure

```text
project_enfold12/
├── public/
│   ├── app.js          # Frontend logic, voice input, verdict rendering, follow-up
│   └── index.html      # Mobile-friendly UI
├── server.js           # Express server, link checker, safety filter, Gemini API calls
├── .env.example        # Environment variable template
└── package.json
```

## Getting Started

### Prerequisites

- **Node.js 18+** (required for built-in `fetch`)
- A **Gemini API key**

### Setup & Run

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example` and add your Gemini API key:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   PORT=3000
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your browser (use Chrome or Edge for `SpeechRecognition` voice input).

## API Endpoints

- `POST /api/check` — Accepts `{ "message": "..." }` and returns `{ verdict, reason, nextStep, linkFlags }`.
- `POST /api/followup` — Accepts `{ originalMessage, question, previousResult }` and returns `{ answer }`.

## Synthetic Test Examples

Use synthetic messages only when testing, for example:
- `Your KYC is suspended. Update now at bit.ly/kyc-demo-test`
- `Download bank-verify-demo.apk from http://example.com/bank-verify-demo.apk to avoid account freeze.`
- `Reminder: Your library book is due back on Friday at 5 PM.`

## Known Limits

This is an early first draft and leaves out several features on purpose:
- **No Part B or Part C**: Emergency incident workflows and scam call drills are not implemented.
- **No voice output**: There is no text-to-speech (`speechSynthesis`) and no Repeat button.
- **English-only verdicts and input**: There is no Hindi or Hinglish understanding; voice input is `en-IN` only, verdicts and follow-ups stay in English, and the Hindi toggle only changes the heading and button labels.
- **No offline/rule-based fallback**: If `GEMINI_API_KEY` is missing or the Gemini API call fails, the app shows `"Something went wrong, please try again."`
- **No screenshot upload**: Text and English voice only.
- **Browser support**: `SpeechRecognition` availability varies across mobile browsers (works best on Chrome/Edge over `localhost` or HTTPS).
- **Basic standard UI**: Uses standard 16px text, standard buttons, and a single-colour theme — not specially optimised for 50+ users.
- **No extras**: No PWA support, latency logging, automated tests, or deployment config.
