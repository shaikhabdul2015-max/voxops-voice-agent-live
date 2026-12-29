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
    <h2>🎙️ VoxOps Direct Voice AI</h2>
    <div style="margin-bottom:10px">
      <button id="mFast" onclick="setMode(true)" style="padding:7px 14px;font-size:13px;border-radius:20px;border:none;font-weight:bold;background:#22c55e;color:#000;margin-right:6px">⚡ Direct Instant (0.2s)</button>
      <button id="mHd" onclick="setMode(false)" style="padding:7px 14px;font-size:13px;border-radius:20px;border:none;font-weight:bold;background:#1e293b;color:#fff">🎙️ HD Human Voice</button>
    </div>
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
      let hist = [], on = false, speaking = false, curLang = 'hi', turnId = 0, currentAudio = null, fastMode = true, apiKey = '';
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) { rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = false; }

      fetch('/cfg').then(r => r.json()).then(d => { apiKey = d.k; }).catch(() => {});

      function stopAllAudio() {
        turnId++;
        if (currentAudio) { try { currentAudio.pause(); currentAudio.src = ''; } catch(_) {} currentAudio = null; }
        speechSynthesis.cancel();
      }

      window.setMode = (m) => {
        stopAllAudio(); speaking = false; fastMode = m;
        document.getElementById('mFast').style.background = m ? '#22c55e' : '#1e293b';
        document.getElementById('mFast').style.color = m ? '#000' : '#fff';
        document.getElementById('mHd').style.background = !m ? '#22c55e' : '#1e293b';
        document.getElementById('mHd').style.color = !m ? '#000' : '#fff';
        if (on) setTimeout(startMic, 100);
      };

      window.setLang = (l) => {
        stopAllAudio(); speaking = false; hist = []; curLang = l;
        document.getElementById('lHi').style.background = l === 'hi' ? '#38bdf8' : '#1e293b';
        document.getElementById('lHi').style.color = l === 'hi' ? '#000' : '#fff';
        document.getElementById('lEn').style.background = l === 'en' ? '#38bdf8' : '#1e293b';
        document.getElementById('lEn').style.color = l === 'en' ? '#000' : '#fff';
        if (rec) { rec.lang = l === 'en' ? 'en-IN' : 'hi-IN'; try { rec.abort(); } catch(_){} if (on) setTimeout(startMic, 100); }
      };

      function startMic() {
        if (!on || speaking || !rec) return;
        try { rec.lang = curLang === 'en' ? 'en-IN' : 'hi-IN'; rec.start(); st.innerText = curLang === 'en' ? '🎤 Listening (English)...' : '🎤 सुन रहा हूँ (Hindi)...'; } catch (_) {}
      }

      function speakNative(text, lang, myTurn) {
        return new Promise((resolve) => {
          if (myTurn !== turnId || !on) return resolve();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
          u.rate = 1.15;
          u.volume = 1.0;
          u.onend = resolve;
          u.onerror = resolve;
          speechSynthesis.speak(u);
        });
      }

      function playMp3(b64, fallbackText, lang, myTurn) {
        return new Promise((resolve) => {
          if (myTurn !== turnId || !on) return resolve();
          if (b64) {
            const aud = new Audio('data:audio/mp3;base64,' + b64);
            currentAudio = aud; aud.volume = 1.0;
            aud.onended = resolve;
            aud.onerror = resolve;
            aud.play().catch(resolve);
          } else {
            speakNative(fallbackText, lang, myTurn).then(resolve);
          }
        });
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

          const replySpan = document.createElement('span');
          const box = document.createElement('div');
          box.innerHTML = '<b>You:</b> ' + finalTxt + '<br><b>VoxOps:</b> ';
          box.appendChild(replySpan);
          box.appendChild(document.createElement('hr'));
          ch.prepend(box);
          st.innerText = reqLang === 'en' ? '⚡ Instant Reply...' : '⚡ तुरंत जवाब...';

          const sysPrompt = reqLang === 'en'
            ? 'You are VoxOps, a warm human voice assistant. Reply ONLY in clear, natural English. Always start with a short 3-to-4 word opening sentence, then continue smoothly. Give 2 sentences for normal questions, and 4 to 5 sentences for complete stories or jokes. No emojis.'
            : 'You are VoxOps, a warm Hindi voice assistant. Reply ONLY in pure, natural Hindi (Devanagari script). Always start with a short 3-to-4 word opening sentence in Hindi, then continue smoothly. Give 2 sentences for normal questions, and 4 to 5 sentences for complete stories or jokes. No emojis.';

          const queue = [];
          let doneStream = false;
          let wake = null;

          const playerLoop = (async () => {
            while (myTurn === turnId && on) {
              if (queue.length > 0) {
                st.innerText = reqLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';
                const item = queue.shift();
                if (!fastMode) {
                  const audio = await item.audioPromise;
                  await playMp3(audio, item.text, reqLang, myTurn);
                } else { break; }
              } else if (doneStream) {
                break;
              } else {
                await new Promise(r => { wake = r; });
              }
            }
          })();

          const pushSentence = (s) => {
            const clean = s.replace(/[*#_~]/g, '').trim();
            if (!clean) return;
            replySpan.textContent += (replySpan.textContent ? ' ' : '') + clean;
            const audioPromise = fastMode
              ? Promise.resolve(null)
              : fetch('/tts', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: clean, lang: reqLang}) }).then(x => x.json()).then(d => d.audio).catch(() => null);
            queue.push({ text: clean, audioPromise });
            if (wake) { const w = wake; wake = null; w(); }
          };

          try {
            const contents = [
              ...hist.slice(-4).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
              { role: 'user', parts: [{ text: finalTxt }] }
            ];
            const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse&key=' + apiKey, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: sysPrompt }] },
                contents,
                generationConfig: { maxOutputTokens: 450, temperature: 0.7 }
              })
            });

            const reader = gr.body.getReader();
            const decoder = new TextDecoder();
            let sseBuf = '', textBuf = '', fullReply = '';

            while (true) {
              const { done, value } = await reader.read();
              if (done || myTurn !== turnId || !on) break;
              sseBuf += decoder.decode(value, { stream: true });
              const lines = sseBuf.split(String.fromCharCode(10));
              sseBuf = lines.pop() || '';
              for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                const js = line.slice(6).trim();
                if (!js || js === '[DONE]') continue;
                try {
                  const parsed = JSON.parse(js);
                  const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
                  if (delta) {
                    fullReply += delta;
                    textBuf += delta;
                    let m;
                    while ((m = textBuf.match(/^([^।.!?]+[।.!?]+)s*/))) {
                      pushSentence(m[1]);
                      textBuf = textBuf.slice(m[0].length);
                    }
                  }
                } catch (_) {}
              }
            }
            if (textBuf.trim()) pushSentence(textBuf);
            if (fullReply.trim()) { hist.push({role:'user',content:finalTxt},{role:'assistant',content:fullReply.trim()}); if (fastMode && myTurn === turnId && on) { st.innerText = reqLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...'; await speakNative(fullReply.trim(), reqLang, myTurn); } }
          } catch (err) {
            if (myTurn === turnId) st.innerText = 'Err: ' + err.message;
          } finally {
            doneStream = true;
            if (wake) { const w = wake; wake = null; w(); }
            await playerLoop;
            if (myTurn === turnId) {
              speaking = false;
              live.innerText = '';
              if (on) setTimeout(startMic, 120);
            }
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 120); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 250); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('DIRECT_GEMINI_V14_READY'));
