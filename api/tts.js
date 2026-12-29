import { EdgeTTS } from 'node-edge-tts';
import fs from 'fs';
import os from 'os';
import path from 'path';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const { text, lang = 'hi' } = req.body || {};
    if (!text) return res.status(200).json({ audio: null });
    const voice = lang === 'en' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';
    const tts = new EdgeTTS({ voice, lang: lang === 'en' ? 'en-IN' : 'hi-IN', outputFormat: 'audio-24khz-48kbitrate-mono-mp3', rate: '+2%' });
    const tmpFile = path.join(os.tmpdir(), 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.mp3');
    await tts.ttsPromise(text, tmpFile);
    const audio = fs.readFileSync(tmpFile).toString('base64');
    fs.unlinkSync(tmpFile);
    res.status(200).json({ audio });
  } catch (e) {
    res.status(200).json({ audio: null, ttsErr: e.message });
  }
}
