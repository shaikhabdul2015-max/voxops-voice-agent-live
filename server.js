import express from 'express';
import { EdgeTTS } from 'node-edge-tts';
import fs from 'fs';
import os from 'os';
import path from 'path';

const app = express();
app.use(express.json());

app.get('/cfg', (req, res) => {
  res.json({ k: process.env.GEMINI_API_KEY || '' });
});

app.post('/tts', async (req, res) => {
  try {
    const { text, lang = 'hi' } = req.body;
    if (!text) return res.json({ audio: null });
    const voice = lang === 'en' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';
    const tts = new EdgeTTS({ voice, lang: lang === 'en' ? 'en-IN' : 'hi-IN', outputFormat: 'audio-24khz-48kbitrate-mono-mp3' });
    const tmpFile = path.join(os.tmpdir(), 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.mp3');
    await tts.ttsPromise(text, tmpFile);
    const audio = fs.readFileSync(tmpFile).toString('base64');
    fs.unlinkSync(tmpFile);
    res.json({ audio });
  } catch (_) { res.json({ audio: null }); }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Smooth Human AI</h2>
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
      let hist = [], on = false, speaking = false, curLang = 'hi', turnId = 0, currentAudio = null, apiKey = '';
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) { rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = false; }

      fetch('/cfg').then(r => r.json()).then(d => { apiKey = d.k; }).catch(() => {});

      function stopAllAudio() {
        turnId++;
        if (currentAudio) { try { currentAudio.pause(); currentAudio.src = ''; } catch(_) {} currentAudio = null; }
        speechSynthesis.cancel();
      }

      window.setLang = (l) => {
        stopAllAudio(); speaking = false; hist = []; curLang = l;
        document.getElementById('lHi').style.background = l === 'hi' ? '#38bdf8' : '#1e293b';
        document.getElementById('lHi').style.color = l === 'hi' ? '#000' : '#fff';
        document.getElementById('lEn').style.background = l === 'en' ? '#38bdf8' : '#1e293b';
        document.getElementById('lEn').style.color = l === 'en' ? '#000' : '#fff';
        if (rec) { rec.lang = l === 'en' ? 'en-IN' : 'hi-IN'; try { rec.abort(); } catch(_){} if (on) setTimeout(startMic, 120); }
      };

      function startMic() {
        if (!on || speaking || !rec) return;
        try { rec.lang = curLang === 'en' ? 'en-IN' : 'hi-IN'; rec.start(); st.innerText = curLang === 'en' ? '🎤 Listening (English)...' : '🎤 सुन रहा हूँ (Hindi)...'; } catch (_) {}
      }

      function finishSpeaking(myTurn) {
        if (myTurn !== turnId) return;
        speaking = false; live.innerText = '';
        if (on) setTimeout(startMic, 200);
      }

      btn.onclick = async () => {
        if (!rec) return st.innerText = 'Please use Chrome browser';
        if (!apiKey) {
          try { const d = await (await fetch('/cfg')).json(); apiKey = d.k; } catch(_) {}
        }
        on = !on;
        btn.innerText = on ? 'Stop Talking' : 'Start Talking';
        btn.style.background = on ? '#ef4444' : '#22c55e';
        stopAllAudio(); speaking = false;
        if (on) { startMic(); } else { st.innerText = 'Stopped'; live.innerText = ''; try { rec.abort(); } catch(_) {} }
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

          live.innerText = ''; stopAllAudio();
          const myTurn = turnId, reqLang = curLang;
          speaking = true;
          try { rec.abort(); } catch(_) {}

          ch.innerHTML = '<b>You:</b> ' + finalTxt + '<br>' + ch.innerHTML;
          st.innerText = reqLang === 'en' ? '⚡ Replying...' : '⚡ जवाब तैयार हो रहा है...';

          const sysPrompt = reqLang === 'en'
            ? 'You are VoxOps, a warm human voice assistant. Reply ONLY in clear, natural English. Give concise 2-sentence answers for normal questions, and if asked for a story or joke, tell the complete short story or joke in 4 crisp sentences. No emojis or symbols.'
            : 'You are VoxOps (वॉक्सऑप्स), a warm female Hindi voice assistant. Always use feminine Hindi grammar and verbs (like बताती हूँ, करती हूँ, सकती हूँ, मेरी) because your voice is female. Reply ONLY in pure, natural Hindi (Devanagari script). Give concise 2-sentence answers for normal questions, and if asked for a story or joke, tell the complete short story or joke in 4 crisp sentences in Hindi. No emojis or symbols.';

          try {
            const contents = [
              ...hist.slice(-4).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
              { role: 'user', parts: [{ text: finalTxt }] }
            ];
            // Direct fast call to Gemini from phone
            const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + apiKey, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: sysPrompt }] },
                contents,
                generationConfig: { maxOutputTokens: 1200, temperature: 0.7 }
              })
            });
            const gd = await gr.json();
            if (myTurn !== turnId || !on) return;
            const reply = (gd.candidates?.[0]?.content?.parts?.[0]?.text || gd.error?.message || 'Please try again.').replace(/[*#_~]/g, '').trim();

            hist.push({role:'user',content:finalTxt},{role:'assistant',content:reply});
            ch.innerHTML = '<b>VoxOps:</b> ' + reply + '<br>' + ch.innerHTML;

            // Single continuous HD MP3 for zero stuttering
            const tr = await fetch('/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: reply, lang: reqLang })
            });
            const td = await tr.json();
            if (myTurn !== turnId || !on) return;

            st.innerText = reqLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';
            if (td.audio) {
              const aud = new Audio('data:audio/mp3;base64,' + td.audio);
              currentAudio = aud; aud.volume = 1.0;
              aud.onended = () => finishSpeaking(myTurn);
              aud.onerror = () => finishSpeaking(myTurn);
              await aud.play();
            } else {
              const u = new SpeechSynthesisUtterance(reply);
              u.lang = reqLang === 'en' ? 'en-IN' : 'hi-IN';
              u.onend = () => finishSpeaking(myTurn);
              speechSynthesis.speak(u);
            }
          } catch (err) {
            if (myTurn === turnId) { speaking = false; st.innerText = 'Err: ' + err.message; }
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 150); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 300); };
      }
    </script>
  </body></html>`);
});

if (!process.env.VERCEL) app.listen(process.env.PORT || 8080, () => console.log('SMOOTH_HUMAN_FINAL_READY'));
export default app;
