import 'dotenv/config';
import express from 'express';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';

const app = express();
app.get('/token', async (req, res) => {
  const room = 'voxops-' + Date.now();
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: 'user-' + Math.floor(Math.random()*999) });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true });
  const dispatch = new AgentDispatchClient(process.env.LIVEKIT_URL.replace('wss://', 'https://'), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
  await dispatch.createDispatch(room, 'voxops-agent').catch(()=>{});
  res.json({ token: await at.toJwt(), url: process.env.LIVEKIT_URL, room });
});

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:30px">
  <h2>🎙️ VoxOps Live Voice Agent</h2>
  <p style="color:#38bdf8">Powered by LiveKit + Moss Inference</p>
  <button id="btn" onclick="start()" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
  <div id="status" style="margin-top:20px;color:#94a3b8">Tap button to connect</div>
  <div id="chat" style="margin-top:25px;text-align:left;max-width:500px;margin-inline:auto;background:#1e293b;padding:20px;border-radius:12px;min-height:120px"></div>
  <script src="https://cdn.jsdelivr.net/npm/livekit-client/dist/livekit-client.umd.min.js"></script>
  <script>
  async function start(){ try { try {
    const st = document.getElementById('status');
    st.innerText = 'Connecting to LiveKit...';
    const { token, url } = await (await fetch('/token')).json();
    const room = new LivekitClient.Room();
    room.on(LivekitClient.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === 'audio') { document.body.appendChild(track.attach()); st.innerText = '🔊 Agent Connected & Speaking!'; }
    });
    room.on(LivekitClient.RoomEvent.TranscriptionReceived, (segs, p) => {
      const txt = segs.map(s=>s.text).join(' ');
      if(txt) document.getElementById('chat').innerHTML = '<b>'+(p?.isLocal?'You':'VoxOps')+':</b> '+txt+'<br>' + document.getElementById('chat').innerHTML;
    });
    await room.connect(url, token);
    await room.localParticipant.setMicrophoneEnabled(true);
    st.innerText = '🎤 Mic Live! Speak now...';
  }
  } catch(e) { document.getElementById('status').innerText = 'Err: ' + e.message; } </script></body></html>`);
});
app.listen(process.env.PORT || 8080, () => console.log('WEB_UI_READY_8080'));
