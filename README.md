# 🎙️ VoxOps Voice Agent Live

A real-time, natural-sounding **Bilingual AI Voice Assistant** (Hindi & English) built with **Node.js**, **Express 5**, **Google Gemini 3.5 Flash-Lite**, and **Neural Text-to-Speech** (`Swara` & `Neerja`). Engineered with a parallel audio pre-fetching pipeline (`v19`) for gapless, human-like conversations and 10-minute multi-chapter narrations.

🌐 **Live App Demo:** [https://voxops-voice-agent-live-5jzs.vercel.app](https://voxops-voice-agent-live-5jzs.vercel.app)

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    User(["User Voice"]) -->|"Web Speech API"| UI["index.html Frontend"]
    UI -->|"Fetch Config"| CFG["/api/cfg.js"]
    UI -->|"Direct Prompt / 5 Chapters"| Gemini["Google Gemini 3.5 Flash-Lite"]
    Gemini -->|"Natural Text Stream"| UI
    UI -->|"Parallel 3-Clip Queue"| TTS["/api/tts.js Neural TTS"]
    TTS -->|"MP3 Audio Base64"| UI
    UI -->|"Gapless Playback"| Speaker(["Swara / Neerja Voice"])
```

---

## ⚡ Parallel Audio Pipeline (Zero-Pause Flow)

```mermaid
sequenceDiagram
    participant U as User (Mic)
    participant F as Frontend (v19)
    participant G as Gemini 3.5 Flash-Lite
    participant T as Neural TTS (/api/tts)

    U->>F: Speaks query or "10-minute story"
    F->>G: Requests Chapter 1 (300+ words)
    G-->>F: Returns Chapter 1 text
    par Parallel Audio Pre-fetch
        F->>T: Fetch Chunk 1 MP3
        F->>T: Fetch Chunk 2 MP3
        F->>T: Fetch Chunk 3 MP3
    end
    T-->>F: Plays Chunk 1 immediately
    Note over F,T: Next chunks buffer in background while speaking
    F->>G: Pre-fetches Chapter 2..5 seamlessly
```

---

## ✨ Key Features

- **Natural Neural Human Voices:** Powered by `hi-IN-SwaraNeural` (Hindi) and `en-IN-NeerjaNeural` (Indian English) for expressive, realistic speech.
- **Parallel Audio Pipeline (`v19`):** Pre-fetches up to 3 upcoming MP3 audio chunks in parallel while speaking, eliminating pauses between sentences.
- **10-Minute Multi-Chapter Narration:** Automatically expands long story or deep-dive explanation requests into 5 seamless chapters (~1,500+ words).
- **Gender-Aware Hindi Grammar:** Configured with natural feminine Hindi phrasing for Swara while addressing users respectfully.
- **Instant Bilingual Switcher:** One-tap switching between Hindi and English voice recognition and synthesis.
- **Dual-Cloud Ready:** Runs seamlessly on both **Vercel** (Serverless) and **Render**.

---

## 📁 Project Structure

```text
voxops-voice-agent-live/
├── index.html        # Bilingual Voice UI, Speech Recognition & Parallel Audio Queue
├── server.js         # Express 5 server (Render & Vercel compatible)
├── api/
│   ├── cfg.js        # Serverless endpoint to securely supply Gemini API config
│   └── tts.js        # Serverless Neural Text-to-Speech MP3 generator
└── package.json      # Project dependencies (express, node-edge-tts)
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** (v18 or higher)
- A **Google Gemini API Key** (`GEMINI_API_KEY`)

### Environment Variable
Set the following environment variable in your **Vercel** or **Render** dashboard (or a local `.env` file):
```env
GEMINI_API_KEY=your_google_gemini_api_key
```

### Run Locally
```bash
git clone https://github.com/shaikhabdul2015-max/voxops-voice-agent-live.git
cd voxops-voice-agent-live
npm install
node server.js
```
Open `http://localhost:8080` in Google Chrome and tap **Start Talking**.
