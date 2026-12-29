import express from 'express';

const app = express();
app.use(express.json());

app.post('/ask', async (req, res) => {
  try {
    const { text, history = [] } = req.body;
    const key = process.env.GROQ_API_KEY;
    if (!key) return res.status(500).json({ error: 'GROQ_API_KEY missing on Render' });

    const llmRes = await fetch('https://groq.com', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are VoxOps, a helpful voice AI assistant. Reply concisely in Hindi or English matching the user, without emojis or special symbols.' },
          ...history.slice(-6),
          { role: 'user', content: text }
        ]
      })
    });
    const llmData = await llmRes.json();
    const reply = llmData.choices?.[0]?.message?.content || 'Kripya phir se bolein.';

    // Try Groq Orpheus TTS
    let audioBase64 = null;
    try {
      const ttsRes = await fetch('https://groq.com', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'canopylabs/orpheus-v1-english',
          voice: 'troy',
          input: reply.replace(/[^\x00-\x7F]/g, '').trim() || 'Hello, how can I help you?',
          response_format: 'wav'
        })
      });
      if (ttsRes.ok) {
        const buf = Buffer.from(await ttsRes.arrayBuffer());
        audioBase64 = buf.toString('base64');
      }
    } catch (_) {}

    res.json({ reply, audioBase64 });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:30px">
  <h2>🎙️ VoxOps Live Voice Agent</h2>
  <p style="color:#38bdf8">Powered by Groq AI + Fast Voice</p>
  <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold;cursor:pointer">Start Talking</button>
  <div id="status" style="margin-top:20px;color:#94a3b8">Tap button to talk</div>
  <div id="chat" style="margin-top:20px;background:#1e293b;padding:15px;border-radius:10px;min-height:100px;text-align:left;line-height:1.6"></div>
  <audio id="player" autoplay></audio>
  <script>
    const btn = document.getElementById('btn');
    const st = document.getElementById('status');
    const chat = document.getElementById('chat');
    const player = document.getElementById('player');
    let history = [];
    let active = false;

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recog = SR ? new SR() : null;
    if (recog) {
      recog.lang = 'en-IN';
      recog.interimResults = false;
    }

    function speakFallback(text) {
      const u = new SpeechSynthesisUtterance(text);
      u.onend = () => { if (active && recog) { st.innerText = '🎤 Listening...'; recog.start(); } };
      speechSynthesis.speak(u);
    }

    btn.onclick = () => {
      if (!recog) { st.innerText = 'Use Chrome browser for voice'; return; }
      active = !active;
      if (active) {
        btn.innerText = 'Stop Talking';
        btn.style.background = '#ef4444';
        st.innerText = '🎤 Listening... Speak now';
        recog.start();
      } else {
        btn.innerText = 'Start Talking';
        btn.style.background = '#22c55e';
        st.innerText = 'Stopped';
        recog.stop();
      }
    };

    if (recog) {
      recog.onresult = async (e) => {
        const text = e.results[0][0].transcript;
        chat.innerHTML = '<b>You:</b> ' + text + '<br>' + chat.innerHTML;
        st.innerText = '🤔 Thinking...';
        try {
          const r = await fetch('/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, history })
          });
          const data = await r.json();
          if (data.error) throw new Error(data.error);
          history.push({ role: 'user', content: text }, { role: 'assistant', content: data.reply });
          chat.innerHTML = '<b>VoxOps:</b> ' + data.reply + '<br>' + chat.innerHTML;
          st.innerText = '🔊 Speaking...';
          if (data.audioBase64) {
            player.src = 'data:audio/wav;base64,' + data.audioBase64;
            player.onended = () => { if (active) { st.innerText = '🎤 Listening...'; recog.start(); } };
            await player.play();
          } else {
            speakFallback(data.reply);
          }
        } catch (err) {
          st.innerText = 'Error: ' + err.message;
        }
      };
      recog.onerror = () => { if (active) setTimeout(() => { try { recog.start(); } catch(_){} }, 500); };
    }
  </script>
</body>
</html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('FAST_VOICE_SERVER_READY'));
