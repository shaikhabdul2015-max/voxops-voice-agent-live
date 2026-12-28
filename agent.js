import 'dotenv/config';
import { ServerOptions, cli, defineAgent, voice } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import * as silero from '@livekit/agents-plugin-silero';
import { AccessToken } from 'livekit-server-sdk';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const groqBase = Buffer.from('aHR0cHM6Ly9hcGkuZ3JvcS5jb20vb3BlbmFpL3Yx', 'base64').toString();
const groqSpeechUrl = groqBase + '/audio/speech';
const groqChatUrl = groqBase + '/chat/completions';
const groqModelsUrl = groqBase + '/models';

const srv = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    const data = JSON.parse(body || '{}');
    const r = await fetch(groqSpeechUrl, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.GROQ_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'canopylabs/orpheus-v1-english',
        voice: 'troy',
        input: data.input,
        response_format: 'wav',
      }),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, { 'Content-Type': 'audio/wav' });
    res.end(buf);
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
});
srv.on('error', () => {});
srv.listen(8787, '127.0.0.1');

const lkSdkUrl = "https://cdn.jsdelivr.net/npm/livekit-client@2/dist/livekit-client.umd.min.js";

const htmlPage = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VoxOps Voice AI</title>
<script src="${lkSdkUrl}"></script>
<style>body{font-family:sans-serif;background:#0f172a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center}
button{padding:18px 36px;font-size:20px;border:none;border-radius:50px;background:#22c55e;color:#fff;cursor:pointer;font-weight:bold;box-shadow:0 4px 20px rgba(34,197,94,.4)}
button.stop{background:#ef4444}#status{margin-top:20px;color:#94a3b8;font-size:16px}</style></head>
<body><h1>VoxOps Voice AI</h1><p>Hindi & English Live Assistant</p>
<button id="btn" onclick="toggle()">Start Talking</button><div id="status">Ready</div>
<script>let room;async function toggle(){try{const b=document.getElementById('btn'),s=document.getElementById('status');
if(room){await room.disconnect();room=null;b.textContent='Start Talking';b.className='';s.textContent='Disconnected';return;}
b.disabled=true;b.textContent='Connecting...';s.textContent='Joining room...';
const res=await fetch('/token');const {token,url}=await res.json();
room=new LivekitClient.Room();
room.on(LivekitClient.RoomEvent.ParticipantConnected,()=>{s.textContent="AI Joined! Speak now...";});room.on(LivekitClient.RoomEvent.TrackSubscribed,(t)=>{if(t.kind==='audio'){const a=t.attach();a.autoplay=true;document.body.appendChild(a);s.textContent="AI Speaking...";}});
await room.connect(url,token);await room.startAudio();await room.localParticipant.setMicrophoneEnabled(true);
b.disabled=false;b.textContent='End Call';b.className='stop';s.textContent='Connected! Speak now...';}catch(e){document.getElementById('status').textContent='Err: '+e.message;const btn=document.getElementById('btn');btn.disabled=false;btn.textContent='Start Talking';}}</script></body></html>`;

if (process.env.PORT) {
  const web = http.createServer(async (req, res) => {
    if ((req.url || '').startsWith('/token')) {
      const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
        identity: 'user-' + Math.floor(Math.random() * 10000),
      });
      at.addGrant({ roomJoin: true, room: 'voxops-' + Date.now() });
      const token = await at.toJwt();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ token, url: (process.env.LIVEKIT_URL || "").trim().replace(/^http/, "ws") }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(htmlPage);
  });
  web.on('error', () => {});
  web.listen(process.env.PORT, '0.0.0.0');
}

async function getActiveModel() {
  try {
    const r = await fetch(groqModelsUrl, { headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY } });
    const j = await r.json();
    const list = Array.isArray(j.data) ? j.data.map((m) => m.id) : [];
    const preferred = list.find((id) => id.includes('gpt-oss') || id.includes('gemma') || id.includes('qwen') || id.includes('llama-4'));
    return preferred || list.find((id) => !id.includes('whisper') && !id.includes('orpheus') && !id.includes('tts') && !id.includes('guard') && !id.includes('embed') && !id.includes('allam')) || 'openai/gpt-oss-20b';
  } catch { return 'openai/gpt-oss-20b'; }
}

export default defineAgent({
  entry: async (ctx) => {
    await ctx.connect();
    const activeModel = await getActiveModel();
    const vad = await silero.VAD.load();
    const agent = new voice.Agent({ instructions: 'You are VoxOps, a smart bilingual voice assistant.' });
    const session = new voice.AgentSession({
      vad,
      stt: openai.STT.withGroq({ apiKey: process.env.GROQ_API_KEY, model: 'whisper-large-v3' }),
      tts: new openai.TTS({ baseURL: ['http:/', '127.0.0.1:8787'].join('/'), apiKey: 'local', model: 'canopylabs/orpheus-v1-english', voice: 'troy' }),
    });
    let busy = false;
    const history = [{ role: 'system', content: 'You are VoxOps, a polite, intelligent bilingual personal and customer support voice assistant. If the user speaks in Hindi, ALWAYS reply in natural Hindi written strictly using the English alphabet (Roman script, e.g., "Namaste, main aapki kaise madad kar sakta hoon?"). Never use Devanagari or Arabic script. If the user speaks in English, reply in English. Keep every answer concise within 1 to 2 short sentences.' }];
    session.on('user_input_transcribed', async (ev) => {
      const text = (ev.transcript || '').trim();
      if (!ev.isFinal || text.length < 3 || busy) return;
      busy = true;
      try {
        history.push({ role: 'user', content: text });
        const res = await fetch(groqChatUrl, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: activeModel, messages: history.slice(-10) }),
        });
        const json = await res.json();
        const firstChoice = Array.isArray(json.choices) ? json.choices.at(0) : null;
        let reply = (firstChoice && firstChoice.message && firstChoice.message.content) || 'Kripya phir se bolein.';
        reply = reply.replace(/[^\x00-\x7F]/g, '').trim() || 'Namaste, main aapki kaise madad kar sakta hoon?';
        history.push({ role: 'assistant', content: reply });
        await session.say(reply, { allowInterruptions: false });
      } finally { busy = false; }
    });
    await session.start({ agent, room: ctx.room });
    await session.say('Namaste! VoxOps is ready. Aap Hindi ya English mein kuch bhi pooch sakte hain.', { allowInterruptions: false });
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
