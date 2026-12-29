import express from 'express';
const app = express();
app.use(express.json());

app.post('/ask', async (req, res) => {
  try {
    const { text, lang = 'hi', history = [] } = req.body;
    const key = process.env.GROQ_API_KEY;
    if (!key) return res.status(500).json({ error: 'GROQ_API_KEY missing' });

    let model = 'llama-3.3-70b-versatile';
    try {
      const mRes = await fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } });
      const mData = await mRes.json();
      const list = mData.data || [];
      const preferred = list.find(m => /llama-3\.3-70b|gpt-oss-120b|gpt-oss-20b|gemma2/i.test(m.id))
        || list.find(m => /llama|gemma/i.test(m.id) && !/guard|whisper|orpheus|tts|vision/i.test(m.id));
      if (preferred) model = preferred.id;
    } catch (_) {}

    const sysPrompt = lang === 'en'
      ? 'You are VoxOps Voice AI. Reply ONLY in clear, natural English in 2 short sentences. No emojis.'
      : 'Tum VoxOps Voice AI ho. Hamesha shuddh aur saral Hindi (Devanagari lipi) mein 2 chhote vakyon mein jawab do. Koi emoji mat lagao.';

    const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 300,
        messages: [
          { role: 'system', content: sysPrompt },
          ...history.slice(-4),
          { role: 'user', content: text }
        ]
      })
    });
    const d1 = await r1.json();
    const reply = d1.choices?.[0]?.message?.content || d1.error?.message || (lang === 'en' ? 'Please say that again.' : 'कृपया फिर से बोलें।');
    res.json({ reply });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Voice AI</h2>
    <div style="margin-bottom:18px">
      <button id="lHi" onclick="setLang('hi')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#38bdf8;color:#000;margin-right:8px">🇮🇳 Hindi</button>
      <button id="lEn" onclick="setLang('en')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#1e293b;color:#fff">🇬🇧 English</button>
    </div>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:15px;color:#38bdf8;font-weight:bold">Tap button to talk</div>
    <div id="live" style="margin-top:8px;color:#94a3b8;font-size:14px;min-height:20px"></div>
    <div id="ch" style="margin-top:15px;background:#1e293b;padding:15px;border-radius:10px;min-height:120px;text-align:left;line-height:1.6"></div>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), live = document.getElementById('live'), ch = document.getElementById('ch');
      let hist = [], on = false, speaking = false, curLang = 'hi';
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) {
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
      }

      speechSynthesis.getVoices();
      speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();

      window.setLang = (l) => { hist = [];
        curLang = l;
        document.getElementById('lHi').style.background = l === 'hi' ? '#38bdf8' : '#1e293b';
        document.getElementById('lHi').style.color = l === 'hi' ? '#000' : '#fff';
        document.getElementById('lEn').style.background = l === 'en' ? '#38bdf8' : '#1e293b';
        document.getElementById('lEn').style.color = l === 'en' ? '#000' : '#fff';
        if (rec) {
          rec.lang = l === 'en' ? 'en-IN' : 'hi-IN';
          if (on && !speaking) { try { rec.abort(); } catch(_){} setTimeout(startMic, 250); }
        }
      };

      function startMic() {
        if (!on || speaking || !rec) return;
        try {
          rec.lang = curLang === 'en' ? 'en-IN' : 'hi-IN';
          rec.start();
          st.innerText = curLang === 'en' ? '🎤 Listening (English)...' : '🎤 सुन रहा हूँ (Hindi)...';
        } catch (_) {}
      }

      function speakSmooth(text) {
        speaking = true;
        try { rec.abort(); } catch(_) {}
        speechSynthesis.cancel();

        const targetLang = curLang === 'en' ? 'en-IN' : 'hi-IN';
        const voices = speechSynthesis.getVoices();
        const chosenVoice = voices.find(v => v.lang.includes(targetLang)) || voices.find(v => v.lang.includes(curLang));

        const chunks = text.match(/[^।.!?]+[।.!?]*/g) || [text];
        let idx = 0;

        function nextChunk() {
          if (!on || idx >= chunks.length) {
            speaking = false;
            live.innerText = '';
            if (on) setTimeout(startMic, 350);
            return;
          }
          const part = chunks[idx++].trim();
          if (!part) return nextChunk();
          const u = new SpeechSynthesisUtterance(part);
          u.lang = targetLang;
          u.volume = 1.0;
          u.rate = 1.15;
          if (chosenVoice) u.voice = chosenVoice;
          u.onend = nextChunk;
          u.onerror = nextChunk;
          speechSynthesis.speak(u);
        }
        nextChunk();
      }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'Please use Chrome browser';
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        if (on) {
          startMic();
        } else {
          speaking = false;
          st.innerText = 'Stopped';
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
          if (interimTxt) live.innerText = interimTxt;
          if (!finalTxt.trim()) return;

          live.innerText = '';
          speaking = true;
          try { rec.abort(); } catch(_) {}
          ch.innerHTML = '<b>You:</b> ' + finalTxt + '<br>' + ch.innerHTML;
          st.innerText = curLang === 'en' ? '🤔 Thinking...' : '🤔 सोच रहा हूँ...';

          try {
            const r = await fetch('/ask', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: finalTxt, lang: curLang, history: hist}) });
            const d = await r.json();
            if (d.error) throw new Error(d.error);
            hist.push({role:'user',content:finalTxt},{role:'assistant',content:d.reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + d.reply + '<br>' + ch.innerHTML;
            st.innerText = curLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';
            speakSmooth(d.reply);
          } catch (err) {
            speaking = false;
            st.innerText = 'Err: ' + err.message;
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 250); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 500); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('BILINGUAL_V4_READY'));
