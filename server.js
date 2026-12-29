import express from 'express';
const app = express();
app.use(express.json());

app.post('/ask', async (req, res) => {
  try {
    const { text, history = [] } = req.body;
    const key = process.env.GROQ_API_KEY;
    if (!key) return res.status(500).json({ error: 'GROQ_API_KEY missing' });

    let model = 'llama-3.3-70b-versatile';
    try {
      const mRes = await fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } });
      const mData = await mRes.json();
      const valid = (mData.data || []).find(m => /llama|gpt-oss|gemma|qwen/i.test(m.id) && !/guard|whisper|orpheus|tts|vision/i.test(m.id));
      if (valid) model = valid.id;
    } catch (_) {}

    const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'Tum VoxOps Hindi Voice AI ho. User kuch bhi bole (Hindi, Hinglish ya English), tum hamesha saral aur spasht Hindi (Devanagari lipi) mein chhota aur sahi jawab do. Koi emoji mat lagao.' },
          ...history.slice(-6),
          { role: 'user', content: text }
        ]
      })
    });
    const d1 = await r1.json();
    const reply = d1.choices?.[0]?.message?.content || d1.error?.message || 'कृपया फिर से बोलें।';
    res.json({ reply });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Hindi Voice AI</h2>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:15px;color:#38bdf8;font-weight:bold">बात करने के लिए बटन दबाएं</div>
    <div id="live" style="margin-top:8px;color:#94a3b8;font-size:14px;min-height:20px"></div>
    <div id="ch" style="margin-top:15px;background:#1e293b;padding:15px;border-radius:10px;min-height:120px;text-align:left;line-height:1.6"></div>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), live = document.getElementById('live'), ch = document.getElementById('ch');
      let hist = [], on = false, speaking = false;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) {
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
      }

      function startMic() {
        if (!on || speaking || !rec) return;
        try {
          rec.start();
          st.innerText = '🎤 सुन रहा हूँ... बोलिए';
        } catch (_) {}
      }

      function speakHindi(text) {
        speaking = true;
        try { rec.abort(); } catch(_) {}
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'hi-IN';
        u.volume = 1.0;
        u.rate = 1.0;
        const hiVoice = speechSynthesis.getVoices().find(v => v.lang.includes('hi'));
        if (hiVoice) u.voice = hiVoice;
        const done = () => {
          speaking = false;
          live.innerText = '';
          if (on) setTimeout(startMic, 500);
        };
        u.onend = done;
        u.onerror = done;
        speechSynthesis.speak(u);
      }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'कृपया Chrome ब्राउज़र का उपयोग करें';
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        if (on) {
          startMic();
        } else {
          speaking = false;
          st.innerText = 'बंद किया गया';
          live.innerText = '';
          try { rec.abort(); } catch(_) {}
          speechSynthesis.cancel();
        }
      };

      if (rec) {
        rec.onresult = async (e) => {
          let finalTxt = '', interimTxt = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) finalTxt += e.results[i][0].transcript;
            else interimTxt += e.results[i][0].transcript;
          }
          if (interimTxt) live.innerText = 'सुन रहा हूँ: ' + interimTxt;
          if (!finalTxt.trim()) return;

          live.innerText = '';
          speaking = true;
          try { rec.abort(); } catch(_) {}
          ch.innerHTML = '<b>आप:</b> ' + finalTxt + '<br>' + ch.innerHTML;
          st.innerText = '🤔 जवाब तैयार हो रहा है...';

          try {
            const r = await fetch('/ask', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: finalTxt, history: hist}) });
            const d = await r.json();
            if (d.error) throw new Error(d.error);
            hist.push({role:'user',content:finalTxt},{role:'assistant',content:d.reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + d.reply + '<br>' + ch.innerHTML;
            st.innerText = '🔊 बोल रहा हूँ...';
            speakHindi(d.reply);
          } catch (err) {
            speaking = false;
            st.innerText = 'Err: ' + err.message;
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 300); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 600); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('HINDI_VOICE_V2_READY'));
