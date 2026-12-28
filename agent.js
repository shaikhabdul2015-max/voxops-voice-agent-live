import 'dotenv/config';
import { ServerOptions, cli, defineAgent, voice } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import * as silero from '@livekit/agents-plugin-silero';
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

async function getActiveModel() {
  try {
    const r = await fetch(groqModelsUrl, {
      headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY },
    });
    const j = await r.json();
    const list = Array.isArray(j.data) ? j.data.map((m) => m.id) : [];
    const preferred = list.find((id) => id.includes('gpt-oss') || id.includes('gemma') || id.includes('qwen') || id.includes('llama-4'));
    if (preferred) return preferred;
    return (
      list.find(
        (id) =>
          !id.includes('whisper') &&
          !id.includes('orpheus') &&
          !id.includes('tts') &&
          !id.includes('guard') &&
          !id.includes('embed') &&
          !id.includes('allam')
      ) || 'openai/gpt-oss-20b'
    );
  } catch {
    return 'openai/gpt-oss-20b';
  }
}

export default defineAgent({
  entry: async (ctx) => {
    await ctx.connect();
    const activeModel = await getActiveModel();
    console.log('USING_MODEL:', activeModel);
    const vad = await silero.VAD.load();
    const agent = new voice.Agent({
      instructions: 'You are VoxOps, a smart bilingual personal and business voice assistant.',
    });
    const session = new voice.AgentSession({
      vad,
      stt: openai.STT.withGroq({ apiKey: process.env.GROQ_API_KEY, model: 'whisper-large-v3' }),
      tts: new openai.TTS({
        baseURL: ['http:/', '127.0.0.1:8787'].join('/'),
        apiKey: 'local',
        model: 'canopylabs/orpheus-v1-english',
        voice: 'troy',
      }),
    });

    let busy = false;
    const history = [
      {
        role: 'system',
        content:
          'You are VoxOps, a polite, intelligent personal and customer support voice assistant. ' +
          'If the user speaks in Hindi, ALWAYS reply in natural Hindi written strictly using the English alphabet (Roman script, e.g., "Namaste, main aapki kaise madad kar sakta hoon?"). Never use Devanagari or Arabic script. ' +
          'If the user speaks in English, reply in English. Keep every answer concise, helpful, and within 1 to 2 short sentences.',
      },
    ];

    session.on('user_input_transcribed', async (ev) => {
      const text = (ev.transcript || '').trim();
      if (!ev.isFinal || text.length < 3 || busy) return;
      busy = true;
      try {
        console.log('USER:', text);
        history.push({ role: 'user', content: text });
        const res = await fetch(groqChatUrl, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + process.env.GROQ_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: activeModel,
            messages: history.slice(-10),
          }),
        });
        const json = await res.json();
        const firstChoice = Array.isArray(json.choices) ? json.choices.at(0) : null;
        let reply = (firstChoice && firstChoice.message && firstChoice.message.content) || 'Kripya phir se bolein.';
        reply = reply.replace(/[^\x00-\x7F]/g, '').trim() || 'Ek mast joke suniye: Teacher ne pucha homework kyu nahi kiya, bacche ne kaha light nahi thi!';
        history.push({ role: 'assistant', content: reply });
        console.log('AI:', reply);
        await session.say(reply, { allowInterruptions: false });
      } catch (err) {
        console.error('CHAT_ERR:', err);
      } finally {
        busy = false;
      }
    });

    await session.start({ agent, room: ctx.room });
    await session.say('Namaste! VoxOps is ready. Aap Hindi ya English mein kuch bhi pooch sakte hain.', {
      allowInterruptions: false,
    });
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));

if (process.env.PORT) srv.listen(process.env.PORT);
