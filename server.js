import express from 'express';
import { EdgeTTS } from 'node-edge-tts';
import fs from 'fs';
import os from 'os';
import path from 'path';

const app = express();
app.use(express.json());

let cachedModel = null;

async function getFastModel(key) {
  if (cachedModel) return cachedModel;
  try {
    const mRes = await fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } });
    const mData = await mRes.json();
    const list = mData.data || [];
    const preferred = list.find(m => /llama-4|gpt-oss-20b|gemma2-9b|llama-3\.3/i.test(m.id))
      || list.find(m => !/whisper|orpheus|tts|guard|vision|embed|moderation/i.test(m.id));
    if (preferred) cachedModel = preferred.id;
  } catch (_) {}
  return cachedModel || 'openai/gpt-oss-20b';
}

async function synthBase64(text, lang) {
  const voice = lang === 'en' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';
  const tts = new EdgeTTS({ voice, lang: lang === 'en' ? 'en-IN' : 'hi-IN', outputFormat: 'audio-24khz-48kbitrate-mono-mp3' });
  const tmpFile = path.join(os.tmpdir(), 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.mp3');
  await tts.ttsPromise(text, tmpFile);
  const b64 = fs.readFileSync(tmpFile).toString('base64');
  fs.unlinkSync(tmpFile);
  return b64;
}

app.post('/ask', async (req, res) => {
  try {
    const { text, lang = 'hi', history = [] } = req.body;
    const key = process.env.GROQ_API_KEY;
    if (!key) return res.status(500).json({ error: 'GROQ_API_KEY missing' });

    const model = await getFastModel(key);
    const sysPrompt = lang === 'en'
      ? 'You are VoxOps Voice AI. Reply ONLY in warm, natural English. Be crisp for normal questions, and if asked for a joke or story, tell the complete joke with full punchline. No emojis.'
      : 'Tum VoxOps Voice AI ho. Hamesha shuddh aur natural Hindi (Devanagari) mein jawab do. Samanya sawalon ke chhote jawab do, aur chutkula ya kahani puchne par poora chutkula (punchline ke saath) sunao. Koi emoji mat lagao.';

    const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 550,
        messages: [
          { role: 'system', content: sysPrompt },
          ...history.slice(-4),
          { role: 'user', content: text }
        ]
      })
    });
    const d1 = await r1.json();
    if (d1.error) cachedModel = null;
    const reply = (d1.choices?.[0]?.message?.content || d1.error?.message || (lang === 'en' ? 'Please say that again.' : 'कृपया फिर से बोलें।')).replace(/[*#_~]/g, '');

    // Split into first sentence & rest so first audio starts super fast
    const parts = reply.match(/[^।.!?]+[।.!?]*/g) || [reply];
    const firstPart = parts[0].trim();
    const restPart = parts.slice(1).join(' ').trim();

    let firstAudio = null;
    try { firstAudio = await synthBase64(firstPart, lang); } catch (_) {}

    res.json({ reply, firstAudio, restPart });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/tts', async (req, res) => {
  try {
    const { text, lang = 'hi' } = req.body;
    if (!text) return res.json({ audio: null });
    const audio = await synthBase64(text, lang);
    res.json({ audio });
  } catch (_) { res.json({ audio: null }); }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Ultra-Fast Voice AI</h2>
    <div style="margin-bottom:18px">
      <button id="lHi" onclick="setLang('hi')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#38bdf8;color:#000;margin-right:8px">🇮🇳 Hindi (Swara)</button>
      <button id="lEn" onclick="setLang('en')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#1e293b;color:#fff">🇬🇧 English (Neerja)</button>
    </div>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:15px;color:#38bdf8;font-weight:bold">Tap button to talk</div>
    <div id="live" style="margin-top:8px;color:#94a3b8;font-size:14px;min-height:20px"></div>
    <div id="ch" style="margin-top:15px;background:#1e293b;padding:15px;border-radius:10px;min-height:120px;text-align:left;line-height:1.6"></div>
    <audio id="player" playsinline></audio>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), live = document.getElementById('live'), ch = document.getElementById('ch'), player = document.getElementById('player');
      let hist = [], on = false, speaking = false, curLang = 'hi';
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) {
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
      }

      window.setLang = (l) => {
        hist = [];
        curLang = l;
        document.getElementById('lHi').style.background = l === 'hi' ? '#38bdf8' : '#1e293b';
        document.getElementById('lHi').style.color = l === 'hi' ? '#000' : '#fff';
        document.getElementById('lEn').style.background = l === 'en' ? '#38bdf8' : '#1e293b';
        document.getElementById('lEn').style.color = l === 'en' ? '#000' : '#fff';
        if (rec) {
          rec.lang = l === 'en' ? 'en-IN' : 'hi-IN';
          if (on && !speaking) { try { rec.abort(); } catch(_){} setTimeout(startMic, 200); }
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

      function finishSpeaking() {
        speaking = false;
        live.innerText = '';
        if (on) setTimeout(startMic, 250);
      }

      function playClip(b64) {
        return new Promise((resolve) => {
          if (!b64 || !on) return resolve();
          player.src = 'data:audio/mp3;base64,' + b64;
          player.volume = 1.0;
          player.onended = resolve;
          player.onerror = resolve;
          player.play().catch(resolve);
        });
      }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'Please use Chrome browser';
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        if (on) {
          player.play().catch(()=>{});
          startMic();
        } else {
          speaking = false;
          st.innerText = 'Stopped';
          live.innerText = '';
          player.pause();
          try { rec.abort(); } catch(_) {}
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
          st.innerText = curLang === 'en' ? '⚡ Replying...' : '⚡ जवाब आ रहा है...';

          try {
            const r = await fetch('/ask', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: finalTxt, lang: curLang, history: hist}) });
            const d = await r.json();
            if (d.error) throw new Error(d.error);
            hist.push({role:'user',content:finalTxt},{role:'assistant',content:d.reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + d.reply + '<br>' + ch.innerHTML;
            st.innerText = curLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';

            // Fetch remaining audio in parallel while first sentence speaks!
            const restPromise = d.restPart
              ? fetch('/tts', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: d.restPart, lang: curLang}) }).then(x => x.json()).catch(() => ({}))
              : Promise.resolve({});

            await playClip(d.firstAudio);
            const restData = await restPromise;
            if (restData.audio && on) await playClip(restData.audio);
            finishSpeaking();
          } catch (err) {
            speaking = false;
            st.innerText = 'Err: ' + err.message;
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 200); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 400); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('ULTRA_FAST_V6_READY'));
