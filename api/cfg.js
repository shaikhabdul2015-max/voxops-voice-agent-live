export default function handler(req, res) {
  res.status(200).json({ k: (process.env.GEMINI_API_KEY || '').trim() });
}
