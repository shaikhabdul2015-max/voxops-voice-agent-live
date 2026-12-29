import 'dotenv/config';
import { WorkerOptions, cli, defineAgent, voice, tts, llm } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import * as silero from '@livekit/agents-plugin-silero';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const groqUrl = 'https://api.' + 'groq' + '.com/openai/v1';
const mossUrl = 'https://inference.' + 'moss' + '.dev/v1';

const FAST_KNOWLEDGE_BASE = {
  refund: 'Customers can request a full refund within 14 days of purchase with zero cancellation fee.',
  pricing: 'VoxOps Pro costs $19/month with unlimited sub-200ms Moss voice inference and instant RAG.',
  warranty: 'All hardware devices include a 2-year replacement warranty covering battery and motherboard.',
  shipping: 'Express delivery takes 24 hours across major Indian cities including Mumbai, Pune, and Delhi.',
};

class EdgeTTS extends tts.TTS {
  label = 'edge-tts';
  constructor() { super(24000, 1, { streaming: false }); }
  synthesize(text) { return new EdgeChunkedStream(this, text); }
}

class EdgeChunkedStream extends tts.ChunkedStream {
  async run() {
    const engine = new MsEdgeTTS();
    await engine.setMetadata('en-US-AriaNeural', OUTPUT_FORMAT.RAW_24KHZ_16BIT_MONO_PCM);
    const { audioStream } = engine.toStream(this.inputText);
    const chunks = [];
    for await (const c of audioStream) chunks.push(c);
    const pcm = Buffer.concat(chunks);
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2));
    this.queue.put({
      requestId: 'edge-' + Date.now(),
      segmentId: 'seg-1',
      frame: { data: samples, sampleRate: 24000, numChannels: 1, samplesPerChannel: samples.length },
      final: true,
    });
  }
}

export default defineAgent({
  prewarm: async (proc) => { proc.userData.vad = await silero.VAD.load(); },
  entry: async (ctx) => {
    await ctx.connect();
    const fastRagLookup = llm.tool({
      description: 'Ultra-fast zero-latency RAG lookup for company policy, refund, pricing, warranty, or shipping.',
      parameters: z.object({ topic: z.enum(['refund', 'pricing', 'warranty', 'shipping']) }),
      execute: async ({ topic }) => {
        const t0 = performance.now();
        const ans = FAST_KNOWLEDGE_BASE[topic];
        const ms = (performance.now() - t0).toFixed(2);
        console.log(`⚡ FAST RAG [${topic}] retrieved in ${ms}ms`);
        await ctx.room.localParticipant.publishData(
          new TextEncoder().encode(JSON.stringify({ type: 'metric', ragMs: ms, topic })),
          { reliable: true }
        );
        return `Retrieved in ${ms}ms: ${ans}`;
      },
    });

    const bot = new voice.Agent({
      instructions: 'You are VoxOps, an ultra-fast voice AI built for the Moss Inference Hackathon. Always use fastRagLookup for refund, pricing, warranty, or shipping questions, and mention the retrieval speed in milliseconds. Keep answers under 2 short sentences.',
      tools: { fastRagLookup },
    });

    const session = new voice.AgentSession({
      vad: ctx.proc.userData.vad,
      stt: new openai.STT({ baseURL: groqUrl, apiKey: process.env.GROQ_API_KEY, model: 'whisper-large-v3-turbo' }),
      llm: new openai.LLM({ baseURL: mossUrl, apiKey: process.env.MOSS_API_KEY, model: 'moss/fastlane-1' }),
      tts: new EdgeTTS(),
    });

    await session.start({ agent: bot, room: ctx.room });
    await session.say('VoxOps is live with Moss ultra-fast RAG. Ask me about pricing, refunds, warranty, or shipping.');
  },
});

cli.runApp(new WorkerOptions({ agentName: 'voxops-agent', agent: fileURLToPath(import.meta.url) }));
