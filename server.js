import express from 'express';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';

const app = express();

app.get('/token', async (req, res) => {
  try {
    if (!process.env.LIVEKIT_URL || !process.env.LIVEKIT_API_KEY || !process.env.LIVEKIT_API_SECRET) {
      return res.status(500).json({ error: 'Render Environment Variables missing (LIVEKIT_URL/KEY/SECRET)' });
    }
    const room = 'voxops-' + Date.now();
    const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
      identity: 'user-' + Math.floor(Math.random() * 999)
    });
    at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true });
    const dispatch = new AgentDispatchClient(
      process.env.LIVEKIT_URL.replace('wss://', 'https://'),
      process.env.LIVEKIT_API_KEY,
      process.env.LIVEKIT_API_SECRET
    );
    await dispatch.createDispatch(room, 'voxops-agent').catch(() => {});
    res.json({ token: await at.toJwt(), url: process.env.LIVEKIT_URL, room });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:30px">
  <h2>🎙️ VoxOps Live Voice Agent</h2>
  <p style="color:#38bdf8">Powered by LiveKit + Moss Inference</p>
  <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold;cursor:pointer">Start Talking</button>
  <div id="status" style="margin-top:20px;color:#94a3b8">Tap button to connect</div>
  <div id="chat" style="margin-top:20px;background:#1e293b;padding:15px;border-radius:10px;min-height:80px;text-align:left"></div>
  <script src="https://cdn.jsdelivr.net/npm/livekit-client/dist/livekit-client.umd.min.js"></script>
  <script>
    document.getElementById('btn').addEventListener('click', async () => {
      const st = document.getElementById('status');
      try {
        st.innerText = 'Connecting to LiveKit...';
        const res = await fetch('/token');
        const data = await res.json();
        if (!data.token) throw new Error(data.error || 'Token not received');
        const LK = window.LivekitClient || window.livekit;
        if (!LK) throw new Error('LiveKit SDK failed to load');
        const room = new LK.Room();
        room.on(LK.RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === 'audio') {
            document.body.appendChild(track.attach());
            st.innerText = '🔊 Agent Connected & Speaking!';
          }
        });
        room.on(LK.RoomEvent.TranscriptionReceived, (segs, p) => {
          const txt = segs.map(s => s.text).join(' ');
          if (txt) document.getElementById('chat').innerHTML = '<b>' + (p && p.isLocal ? 'You' : 'VoxOps') + ':</b> ' + txt + '<br>' + document.getElementById('chat').innerHTML;
        });
        await room.connect(data.url, data.token);
        await room.localParticipant.setMicrophoneEnabled(true);
        st.innerText = '🎤 Mic Live! Speak now...';
      } catch (e) {
        st.innerText = 'Error: ' + e.message;
      }
    });
  </script>
</body>
</html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('WEB_UI_READY_8080'));
