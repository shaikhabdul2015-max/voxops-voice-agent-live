import express from 'express';
import fs from 'fs';
import path from 'path';
import { EdgeTTS } from 'node-edge-tts';
import os from 'os';

const app = express();
app.use(express.json());

app.get('/api/cfg', (req, res) => {
  res.json({ k: (process.env.GEMINI_API_KEY || '').trim() });
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, lang = 'hi' } = req.body || {};
    if (!text) return res.json({ audio: null });
    const voice = lang === 'en' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';
    const tts = new EdgeTTS({ voice, lang: lang === 'en' ? 'en-IN' : 'hi-IN', outputFormat: 'audio-48khz-192kbitrate-mono-mp3' });
    const tmpFile = path.join(os.tmpdir(), 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.mp3');
    await tts.ttsPromise(text, tmpFile);
    const audio = fs.readFileSync(tmpFile).toString('base64');
    fs.unlinkSync(tmpFile);
    res.json({ audio });
  } catch (e) {
    res.json({ audio: null, ttsErr: e.message });
  }
});

app.use((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8'));
});

if (!process.env.VERCEL) app.listen(process.env.PORT || 8080, () => console.log("BOTH_VERCEL_AND_RENDER_READY"));
export default app;
