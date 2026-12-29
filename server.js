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
    const preferred = list.find(m => /llama-4-scout|llama-3\.3-70b|llama-3\.1-8b|gemma2/i.test(m.id))
      || list.find(m => /llama|gemma/i.test(m.id) && !/guard|whisper|orpheus|tts|vision/i.test(m.id))
      || list.find(m => !/whisper|orpheus|tts|guard|vision|embed|moderation/i.test(m.id));
    if (preferred) cachedModel = preferred.id;
  } catch (_) {}
  return cachedModel || 'meta-llama/llama-4-scout-17b-16e-instruct';
}

async function synthChunk(text, lang) {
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
      ? 'You are VoxOps Voice AI. Speak ONLY in pure, natural English from the very first word. Never use Hindi words. For normal questions give a clear 2 sentence answer. If asked for a story or joke, always tell the COMPLETE story with a proper ending or complete joke with its full punchline (around 5 to 7 sentences). No emojis.'
      : 'तुम वॉक्सऑप्स वॉइस एआई हो। पहली लाइन से अंत तक केवल शुद्ध और सरल हिंदी (देवनागरी लिपि) में ही बोलो। एक भी अंग्रेजी शब्द मत बोलो। सामान्य सवालों के छोटे जवाब दो। यदि कोई कहानी या चुटकुला पूछे, तो हमेशा पूरी कहानी (अंत के संदेश सहित) या पूरा मजेदार चुटकुला (पंचलाइन सहित) 5 से 7 वाक्यों में पूरा सुनाओ। कोई इमोजी मत लगाओ।';

    const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 900,
        messages: [
          { role: 'system', content: sysPrompt },
          ...history.slice(-4),
          { role: 'user', content: text }
        ]
      })
    });
    const d1 = await r1.json();
    if (d1.error) cachedModel = null;
    const msg = d1.choices?.[0]?.message;
    const raw = msg?.content || msg?.reasoning || d1.error?.message || (lang === 'en' ? 'Please say that again.' : 'कृपया फिर से बोलें।');
    const reply = raw.replace(/[*#_~]/g, '').trim();

    // Split reply into clean chunks of ~2 sentences each so long stories never cut off
    const sentences = reply.match(/[^।.!?]+[।.!?]*/g) || [reply];
    const groups = [];
    for (let i = 0; i < sentences.length; i += 2) {
      const part = sentences.slice(i, i + 2).join(' ').trim();
      if (part) groups.push(part);
    }

    const audioList = [];
    for (const part of groups) {
      try {
        const b64 = await synthChunk(part, lang);
        if (b64) audioList.push(b64);
      } catch (_) {}
    }

    res.json({ reply, audioList });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Voice AI</h2>
    <div style="margin-bottom:18px">
      <button id="lHi" onclick="setLang('hi')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#38bdf8;color:#000;margin-right:8px">🇮🇳 Hindi (Swara)</button>
      <button id="lEn" onclick="setLang('en')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#1e293b;color:#fff">🇬🇧 English (Neerja)</button>
    </div>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:15px;color:#38bdf8;font-weight:bold">Tap button to talk</div>
    <div id="live" style="margin-top:8px;color:#94a3b8;font-size:14px;min-height:20px"></div>
    <div id="ch" style="margin-top:15px;background:#1e293b;padding:15px;border-radius:10px;min-height:120px;text-align:left;line-height:1.6"></div>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), live = document.getElementById('live'), ch = document.getElementById('ch');
      let hist = [], on = false, speaking = false, curLang = 'hi', turnId = 0, currentAudio = null;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) {
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
      }

      function stopAllAudio() {
        turnId++;
        if (currentAudio) {
          try { currentAudio.pause(); currentAudio.src = ''; } catch(_) {}
          currentAudio = null;
        }
        speechSynthesis.cancel();
      }

      window.setLang = (l) => {
        stopAllAudio();
        speaking = false;
        hist = [];
        curLang = l;
        document.getElementById('lHi').style.background = l === 'hi' ? '#38bdf8' : '#1e293b';
        document.getElementById('lHi').style.color = l === 'hi' ? '#000' : '#fff';
        document.getElementById('lEn').style.background = l === 'en' ? '#38bdf8' : '#1e293b';
        document.getElementById('lEn').style.color = l === 'en' ? '#000' : '#fff';
        if (rec) {
          rec.lang = l === 'en' ? 'en-IN' : 'hi-IN';
          try { rec.abort(); } catch(_){}
          if (on) setTimeout(startMic, 200);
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

      function finishSpeaking(myTurn) {
        if (myTurn !== turnId) return;
        speaking = false;
        live.innerText = '';
        if (on) setTimeout(startMic, 250);
      }

      function playSingleMp3(b64, myTurn) {
        return new Promise((resolve) => {
          if (myTurn !== turnId || !on) return resolve();
          const aud = new Audio('data:audio/mp3;base64,' + b64);
          currentAudio = aud;
          aud.volume = 1.0;
          aud.onended = resolve;
          aud.onerror = resolve;
          aud.play().catch(resolve);
        });
      }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'Please use Chrome browser';
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        stopAllAudio();
        speaking = false;
        if (on) {
          startMic();
        } else {
          st.innerText = 'Stopped';
          live.innerText = '';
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
          stopAllAudio();
          const myTurn = turnId;
          const reqLang = curLang;
          speaking = true;
          try { rec.abort(); } catch(_) {}

          ch.innerHTML = '<b>You:</b> ' + finalTxt + '<br>' + ch.innerHTML;
          st.innerText = reqLang === 'en' ? '⚡ Thinking...' : '⚡ सोच रहा हूँ...';

          try {
            const r = await fetch('/ask', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: finalTxt, lang: reqLang, history: hist}) });
            const d = await r.json();
            if (myTurn !== turnId || !on) return;
            if (d.error) throw new Error(d.error);

            hist.push({role:'user',content:finalTxt},{role:'assistant',content:d.reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + d.reply + '<br>' + ch.innerHTML;
            st.innerText = reqLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';

            if (d.audioList && d.audioList.length > 0) {
              for (const clip of d.audioList) {
                if (myTurn !== turnId || !on) break;
                await playSingleMp3(clip, myTurn);
              }
              finishSpeaking(myTurn);
            } else {
              const u = new SpeechSynthesisUtterance(d.reply);
              u.lang = reqLang === 'en' ? 'en-IN' : 'hi-IN';
              u.onend = () => finishSpeaking(myTurn);
              speechSynthesis.speak(u);
            }
          } catch (err) {
            if (myTurn === turnId) {
              speaking = false;
              st.innerText = 'Err: ' + err.message;
            }
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 200); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 400); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('COMPLETE_V9_READY'));
