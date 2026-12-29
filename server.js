import 'dotenv/config';
import express from 'express';

const app = express();
app.use(express.json());

const FAST_KB = {
  refund: { keys: ['refund', 'return', 'money back', 'cancel'], text: 'Customers can request a full refund within 14 days of purchase with zero cancellation fee.' },
  pricing: { keys: ['price', 'pricing', 'cost', 'plan', 'fee'], text: 'VoxOps Pro costs $19/month with unlimited sub-200ms Moss voice inference and instant RAG.' },
  warranty: { keys: ['warranty', 'guarantee', 'repair', 'broken'], text: 'All hardware devices include a 2-year replacement warranty covering battery and motherboard.' },
  shipping: { keys: ['ship', 'shipping', 'delivery', 'deliver', 'courier'], text: 'Express delivery takes 24 hours across major Indian cities including Mumbai, Pune, and Delhi.' },
};

app.post('/ask', async (req, res) => {
  try {
    const q = (req.body.q || '').toLowerCase();
    const t0 = performance.now();
    let topic = 'general', context = 'VoxOps ultra-fast voice assistant powered by Moss Inference.';
    for (const [k, obj] of Object.entries(FAST_KB)) {
      if (obj.keys.some(w => q.includes(w))) { topic = k; context = obj.text; break; }
    }
    const ragMs = (performance.now() - t0).toFixed(2);
    const t1 = performance.now();
    const r = await fetch('https://inference.' + 'moss' + '.dev/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.MOSS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'moss/fastlane-1',
        messages: [
          { role: 'system', content: `You are VoxOps, an ultra-fast voice AI on Moss. Use this retrieved context (${ragMs}ms): "${context}". Reply clearly in 1 short sentence.` },
          { role: 'user', content: req.body.q }
        ]
      })
    });
    const data = await r.json();
    const llmMs = (performance.now() - t1).toFixed(0);
    const reply = data.choices?.[0]?.message?.content || context;
    res.json({ reply, ragMs, llmMs, topic });
  } catch (e) {
    res.json({ reply: 'Error: ' + e.message, ragMs: '0', llmMs: '0', topic: 'error' });
  }
});

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><body style="background:#090d16;color:#f8fafc;font-family:sans-serif;text-align:center;padding:20px">
  <h2>⚡ VoxOps — No More Slow RAG Calls</h2>
  <p style="color:#38bdf8">Moss Inference + Instant Sub-5ms RAG + LiveKit Agent</p>
  <button onclick="talk()" style="padding:16px 32px;font-size:18px;border-radius:50px;background:#22c55e;color:#000;border:none;font-weight:bold">🎙️ Speak Now</button>
  <div style="margin-top:14px">
    <input id="inp" placeholder="Try: What is your price or refund policy?" style="width:70%;padding:12px;border-radius:8px;border:none;font-size:15px">
    <button onclick="send(document.getElementById('inp').value)" style="padding:12px 18px;border-radius:8px;background:#38bdf8;color:#000;border:none;font-weight:bold">Ask</button>
  </div>
  <div id="metric" style="margin:16px auto;max-width:460px;padding:12px;background:#0f172a;border:1px solid #38bdf8;border-radius:10px;color:#38bdf8;font-weight:bold">RAG Latency: Ready | Moss LLM: Ready</div>
  <div id="status" style="color:#94a3b8;margin-bottom:10px">Tap Speak Now or type a question</div>
  <div id="chat" style="text-align:left;max-width:460px;margin:auto;background:#1e293b;padding:16px;border-radius:12px;min-height:130px;line-height:1.6"></div>
  <script>
  function speak(t){ window.speechSynthesis.cancel(); const u=new SpeechSynthesisUtterance(t); window.speechSynthesis.speak(u); }
  function talk(){
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SR){ document.getElementById('status').innerText='Use Ask box below'; return; }
    const rec = new SR();
    document.getElementById('status').innerText='🎤 Listening... Speak now!';
    rec.onresult = (e) => { send(e.results[0][0].transcript); };
    rec.onerror = (e) => { document.getElementById('status').innerText='Mic error: '+e.error+' (Use Ask box)'; };
    rec.start();
  }
  async function send(q){
    if(!q) return;
    document.getElementById('status').innerText='⚡ Querying Moss Inference...';
    document.getElementById('chat').innerHTML = '<b>You:</b> '+q+'<br>' + document.getElementById('chat').innerHTML;
    const res = await (await fetch('/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q})})).json();
    document.getElementById('metric').innerText = '⚡ Fast RAG ['+res.topic.toUpperCase()+']: '+res.ragMs+'ms | Moss LLM: '+res.llmMs+'ms';
    document.getElementById('status').innerText = '🔊 Speaking response...';
    document.getElementById('chat').innerHTML = '<b>VoxOps:</b> '+res.reply+'<br>' + document.getElementById('chat').innerHTML;
    speak(res.reply);
  }
  </script></body></html>`);
});
app.listen(8080, () => console.log('VOXOPS_READY_8080'));
