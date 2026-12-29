import express from 'express';
const app = express();
app.use(express.json());

app.post('/ask', async (req, res) => {
  try {
    const { text, history = [] } = req.body;
    const key = process.env.GROQ_API_KEY;
    if (!key) return res.status(500).json({ error: 'GROQ_API_KEY missing' });

    const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'system', content: 'You are VoxOps voice assistant. Reply shortly in Hindi or English matching user without emojis.' },
          ...history.slice(-6),
          { role: 'user', content: text }
        ]
      })
    });
    const d1 = await r1.json();
    const reply = d1.choices?.[0]?.message?.content || d1.error?.message || 'Kripya phir se bolein.';

    let audio = null;
    try {
      const r2 = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'canopylabs/orpheus-v1-english',
          voice: 'troy',
          input: reply.replace(/[^\x00-\x7F]/g, '').trim() || 'Hello, how can I help?',
          response_format: 'wav'
        })
      });
      if (r2.ok) audio = Buffer.from(await r2.arrayBuffer()).toString('base64');
    } catch (_) {}

    res.json({ reply, audio });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:30px">
    <h2>🎙️ VoxOps Voice AI</h2>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:20px;color:#94a3b8">Tap to talk</div>
    <div id="ch" style="margin-top:20px;background:#1e293b;padding:15px;border-radius:10px;min-height:90px;text-align:left"></div>
    <audio id="au" autoplay playsinline></audio>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), ch = document.getElementById('ch'), au = document.getElementById('au');
      let hist = [], on = false;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) { rec.lang = 'en-IN'; rec.interimResults = false; }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'Use Chrome browser';
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        if (on) { st.innerText = '🎤 Listening...'; rec.start(); } else { st.innerText = 'Stopped'; rec.stop(); }
      };

      if (rec) {
        rec.onresult = async (e) => {
          const text = e.results[0][0].transcript;
          ch.innerHTML = '<b>You:</b> ' + text + '<br>' + ch.innerHTML;
          st.innerText = '🤔 Thinking...';
          try {
            const r = await fetch('/ask', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text, history: hist}) });
            const d = await r.json();
            if (d.error) throw new Error(d.error);
            hist.push({role:'user',content:text},{role:'assistant',content:d.reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + d.reply + '<br>' + ch.innerHTML;
            st.innerText = '🔊 Speaking...'; try { rec.abort(); } catch(_){} au.volume = 1.0;
            if (d.audio) {
              au.src = 'data:audio/wav;base64,' + d.audio;
              au.onended = () => { if (on) { st.innerText = '🎤 Listening...'; rec.start(); } };
              await au.play();
            } else {
              const u = new SpeechSynthesisUtterance(d.reply); u.volume = 1.0; u.rate = 1.05;
              u.onend = () => { if (on) { st.innerText = '🎤 Listening...'; rec.start(); } };
              speechSynthesis.speak(u);
            }
          } catch (err) { st.innerText = 'Err: ' + err.message; }
        };
        rec.onerror = () => { if (on) setTimeout(() => { try { rec.start(); } catch(_){} }, 500); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('READY_8080'));
