# ⚡ VoxOps — No More Slow RAG Calls
Ultra-fast real-time Voice AI Assistant powered by **Moss Inference (`moss/fastlane-1`)**, **LiveKit Agents**, and **Sub-5ms Instant RAG Lookup**.

## 🚀 Key Features
- **Zero-Latency RAG Engine**: Sub-5ms retrieval for pricing, refunds, warranty, and shipping policies (replacing slow 1200ms+ vector DB bottlenecks).
- **Moss Inference Integration**: Powered by `moss/fastlane-1` for rapid conversational responses.
- **Dual Voice Architecture**: Includes both a LiveKit WebRTC Agent worker (`agent.js`) and an instant interactive Web Voice UI (`server.js`) with live latency telemetry.

## 🛠️ Setup & Run
1. `npm install`
2. Add `MOSS_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `GROQ_API_KEY` to `.env`
3. Run Web UI: `node server.js`
4. Run LiveKit Worker: `node agent.js dev`
