import express from 'express';
import { EdgeTTS } from 'node-edge-tts';
import fs from 'fs';
import os from 'os';
import path from 'path';

const app = express();
app.use(express.json());

async function synthMP3(text, lang) {
  if (!text || !text.trim()) return null;
  const voice = lang === 'en' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';
  const tts = new EdgeTTS({ voice, lang: lang === 'en' ? 'en-IN' : 'hi-IN', outputFormat: 'audio-24khz-48kbitrate-mono-mp3' });
  const tmpFile = path.join(os.tmpdir(), 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.mp3');
  await tts.ttsPromise(text, tmpFile);
  const b64 = fs.readFileSync(tmpFile).toString('base64');
  fs.unlinkSync(tmpFile);
  return b64;
}

// Server-Sent Events (SSE) endpoint: streams each sentence + its audio the exact millisecond it's generated!
app.post('/ask-stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (obj) => res.write('data: ' + JSON.stringify(obj) + '\n\n');

  try {
    const { text, lang = 'hi', history = [], fastMode = true } = req.body;
    const gemKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    const sysPrompt = lang === "en" ? "You are VoxOps, a warm human voice assistant. Reply ONLY in clear, natural English. Always start with a very short 3-to-4 word opening sentence so voice begins instantly, then continue naturally. Give 2 sentences for normal questions, and 4 to 5 sentences for complete stories or jokes. No emojis." : "You are VoxOps, a warm Hindi voice assistant. Reply ONLY in pure, natural Hindi (Devanagari script). Always start with a very short 3-to-4 word opening sentence in Hindi so voice begins instantly, then continue naturally. Give 2 sentences for normal questions, and 4 to 5 sentences for complete stories or jokes. No emojis."; for stories or jokes tell the complete short story or joke in 4 to 5 sentences. No emojis.'
      : 'तुम वॉक्सऑप्स हो, एक विनम्र हिंदी सहायक। केवल शुद्ध और सरल बोलचाल की हिंदी (देवनागरी लिपि) में छोटे वाक्यों में जवाब दो। सामान्य सवालों के 2 वाक्यों में जवाब दो, और कहानी या चुटकुला पूछने पर 4 से 5 वाक्यों में पूरा सुनाओ। कोई इमोजी मत लगाओ।';

    let buffer = '';
    let fullReply = '';
    let ttsQueue = Promise.resolve(); let idxCount = 0;

    const queueSentence = (sentence) => {
      const clean = sentence.replace(/[*#_~]/g, "").trim();
      if (!clean) return;
      const audioPromise = fastMode ? Promise.resolve(null) : synthMP3(clean, lang).catch(() => null);
      ttsQueue = ttsQueue.then(async () => {
        const audio = await audioPromise;
        sendEvent({ type: "chunk", text: clean, audio });
      });
    };
        } catch (_) {
          sendEvent({ type: 'chunk', text: clean, audio: null });
        }
      });
    };

    if (gemKey) {
      const contents = [
        ...history.slice(-4).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        { role: 'user', parts: [{ text }] }
      ];
      const gr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse&key=' + gemKey, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents,
          generationConfig: { maxOutputTokens: 450, temperature: 0.7 }
        })
      });

      if (!gr.ok) {
        const errTxt = await gr.text();
        sendEvent({ type: 'error', message: errTxt });
        return res.end();
      }

      const reader = gr.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        const lines = sseBuf.split(String.fromCharCode(10));
        sseBuf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (delta) {
              fullReply += delta;
              buffer += delta;
              let match;
              while ((match = buffer.match(/^([^।.!?]+[।.!?]+)\s*/))) {
                queueSentence(match[1]);
                buffer = buffer.slice(match[0].length);
              }
            }
          } catch (_) {}
        }
      }
      if (buffer.trim()) queueSentence(buffer);
    } else if (groqKey) {
      const r1 = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + groqKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          max_tokens: 450,
          messages: [{ role: 'system', content: sysPrompt }, ...history.slice(-4), { role: 'user', content: text }]
        })
      });
      const d1 = await r1.json();
      fullReply = d1.choices?.[0]?.message?.content || 'Please add GEMINI_API_KEY';
      queueSentence(fullReply);
    }

    await ttsQueue;
    sendEvent({ type: 'done', fullReply: fullReply.replace(/[*#_~]/g, '').trim() });
    res.end();
  } catch (e) {
    sendEvent({ type: 'error', message: e.message });
    res.end();
  }
});

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#0b0f19;color:#fff;font-family:sans-serif;text-align:center;padding:25px">
    <h2>🎙️ VoxOps Real-Time Voice AI</h2>
    <div style="margin-bottom:10px"><button id="mFast" onclick="setMode(true)" style="padding:7px 14px;font-size:13px;border-radius:20px;border:none;font-weight:bold;background:#22c55e;color:#000;margin-right:6px">⚡ Instant (0.2s)</button><button id="mHd" onclick="setMode(false)" style="padding:7px 14px;font-size:13px;border-radius:20px;border:none;font-weight:bold;background:#1e293b;color:#fff">🎙️ HD Human</button></div><div style="margin-bottom:18px">
      <button id="lHi" onclick="setLang('hi')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#38bdf8;color:#000;margin-right:8px">🇮🇳 Hindi (Swara)</button>
      <button id="lEn" onclick="setLang('en')" style="padding:10px 20px;font-size:16px;border-radius:25px;border:none;font-weight:bold;background:#1e293b;color:#fff">🇬🇧 English (Neerja)</button>
    </div>
    <button id="btn" style="padding:18px 36px;font-size:20px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">Start Talking</button>
    <div id="st" style="margin-top:15px;color:#38bdf8;font-weight:bold">Tap button to talk</div>
    <div id="live" style="margin-top:8px;color:#94a3b8;font-size:14px;min-height:20px"></div>
    <div id="ch" style="margin-top:15px;background:#1e293b;padding:15px;border-radius:10px;min-height:120px;text-align:left;line-height:1.6"></div>
    <script>
      const btn = document.getElementById('btn'), st = document.getElementById('st'), live = document.getElementById('live'), ch = document.getElementById('ch');
      let hist = [], on = false, speaking = false, curLang = 'hi', turnId = 0, currentAudio = null, fastMode = true;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = SR ? new SR() : null;
      if (rec) { rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = false; }

      function stopAllAudio() {
        turnId++;
        if (currentAudio) { try { currentAudio.pause(); currentAudio.src = ''; } catch(_) {} currentAudio = null; }
        speechSynthesis.cancel();
      }

      window.setMode = (m) => { fastMode = m; document.getElementById("mFast").style.background = m ? "#22c55e" : "#1e293b"; document.getElementById("mFast").style.color = m ? "#000" : "#fff"; document.getElementById("mHd").style.background = !m ? "#22c55e" : "#1e293b"; document.getElementById("mHd").style.color = !m ? "#000" : "#fff"; }; window.setLang = (l) => {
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
            const u = new SpeechSynthesisUtterance(fallbackText);
            u.lang = lang === 'en' ? 'en-IN' : 'hi-IN'; u.rate = 1.15;
            u.onend = resolve;
            u.onerror = resolve;
            speechSynthesis.speak(u);
          }
        });
      }

      btn.onclick = () => {
        if (!rec) return st.innerText = 'Please use Chrome browser';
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
          st.innerText = reqLang === 'en' ? '⚡ Streaming...' : '⚡ तुरंत जवाब आ रहा है...';

          const audioQueue = [];
          let streamFinished = false;
          let wakePlayer = null;

          const playerLoop = (async () => {
            while (myTurn === turnId && on) {
              if (audioQueue.length > 0) {
                st.innerText = reqLang === 'en' ? '🔊 Speaking...' : '🔊 बोल रहा हूँ...';
                const item = audioQueue.shift();
                await playMp3(item.audio, item.text, reqLang, myTurn);
              } else if (streamFinished) {
                break;
              } else {
                await new Promise(r => { wakePlayer = r; });
              }
            }
          })();

          try {
            const resp = await fetch('/ask-stream', {
              method: 'POST',
              headers: {'Content-Type':'application/json'},
              body: JSON.stringify({text: finalTxt, lang: reqLang, history: hist, fastMode})
            });

            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let sseBuf = '';

            while (true) {
              const { done, value } = await reader.read();
              if (done || myTurn !== turnId || !on) break;
              sseBuf += decoder.decode(value, { stream: true });
              const lines = sseBuf.split(String.fromCharCode(10));
              sseBuf = lines.pop() || '';
              for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                try {
                  const ev = JSON.parse(line.slice(6));
                  if (ev.type === 'chunk') {
                    replySpan.textContent += (replySpan.textContent ? ' ' : '') + ev.text;
                    audioQueue.push(ev);
                    if (wakePlayer) { const w = wakePlayer; wakePlayer = null; w(); }
                  } else if (ev.type === 'done') {
                    hist.push({role:'user',content:finalTxt},{role:'assistant',content:ev.fullReply});
                  } else if (ev.type === 'error') {
                    st.innerText = 'Err: ' + ev.message;
                  }
                } catch (_) {}
              }
            }
          } catch (err) {
            if (myTurn === turnId) st.innerText = 'Err: ' + err.message;
          } finally {
            streamFinished = true;
            if (wakePlayer) { const w = wakePlayer; wakePlayer = null; w(); }
            await playerLoop;
            if (myTurn === turnId) {
              speaking = false;
              live.innerText = '';
              if (on) setTimeout(startMic, 150);
            }
          }
        };
        rec.onend = () => { if (on && !speaking) setTimeout(startMic, 150); };
        rec.onerror = () => { if (on && !speaking) setTimeout(startMic, 300); };
      }
    </script>
  </body></html>`);
});

app.listen(process.env.PORT || 8080, () => console.log('REALTIME_STREAM_V13_READY'));
