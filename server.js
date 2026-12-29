import fs from 'fs';
import 'dotenv/config';
import express from 'express';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';

const app = express(); const LANGS = JSON.parse(fs.readFileSync("langs.json","utf8"));
app.get('/token', async (req, res) => {
  const room = 'voxops-' + Date.now();
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: 'user-' + Math.floor(Math.random()*999) });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true });
  const dispatch = new AgentDispatchClient(process.env.LIVEKIT_URL.replace('wss://', 'https://'), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
  await dispatch.createDispatch(room, 'voxops-agent').catch(()=>{});
  res.json({ token: await at.toJwt(), url: process.env.LIVEKIT_URL });
});

app.get('/', (req, res) => {
  const opts = LANGS.map(l=>`<option value="${l[0]}|${l[2]}|${l[1]}">${l[1]}</option>`).join(""); res.send(`<!DOCTYPE html><html><body style="background:#090d16;color:#f8fafc;font-family:sans-serif;text-align:center;padding:24px">
  <h2>⚡ VoxOps — No More Slow RAG Calls</h2>
  <p style="color:#38bdf8">LiveKit WebRTC + Moss Inference + Instant RAG</p>
  <button onclick="start()" style="padding:16px 32px;font-size:18px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold;cursor:pointer">🎙️ Start Voice Demo</button>
  <div id="metric" style="margin:18px auto;max-width:460px;padding:12px;background:#0f172a;border:1px solid #38bdf8;border-radius:10px;color:#38bdf8;font-weight:bold">RAG Latency: Ready (Sub-5ms Engine)</div>
  <div id="status" style="color:#94a3b8;margin-bottom:12px">Tap button to connect</div>
  <div id="chat" style="text-align:left;max-width:460px;margin:auto;background:#1e293b;padding:16px;border-radius:12px;min-height:140px;line-height:1.6"></div>
  <script src="https://jsdelivr.net"></script>
  <script>
  async function start(){
    const st = document.getElementById('status');
    st.innerText = 'Connecting to LiveKit & Moss...';
    const { token, url } = await (await fetch('/token')).json();
    const room = new LivekitClient.Room();
    room.on(LivekitClient.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === 'audio') { document.body.appendChild(track.attach()); st.innerText = '🔊 Agent Connected & Listening!'; }
    });
    room.on(LivekitClient.RoomEvent.DataReceived, (payload) => {
      const msg = JSON.parse(new TextDecoder().decode(payload));
      if (msg.type === 'metric') document.getElementById('metric').innerText = '⚡ Moss Fast RAG [' + msg.topic.toUpperCase() + ']: ' + msg.ragMs + ' ms (vs ~1200ms Slow RAG)';
    });
    room.on(LivekitClient.RoomEvent.TranscriptionReceived, (segs, p) => {
      const txt = segs.map(s=>s.text).join(' ');
      if (txt) document.getElementById('chat').innerHTML = '<b>'+(p?.isLocal?'You':'VoxOps')+':</b> '+txt+'<br>' + document.getElementById('chat').innerHTML;
    });
    await room.connect(url, token);
    await room.localParticipant.setMicrophoneEnabled(true);
  }
  </script></body></html>`);
});
app.listen(8080, () => console.log('WEB_UI_READY_8080'));
