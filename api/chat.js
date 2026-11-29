const https = require('https');

function httpsRequest(options, payload = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, data: JSON.parse(body) });
        } catch (err) {
          reject(new Error('Format respons tidak valid'));
        }
      });
    });
    req.setTimeout(8500, () => {
      req.destroy();
      reject(new Error('TIMEOUT'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { text } = req.body || {};
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY belum dipasang di Vercel' });
  }

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const cleanKey = encodeURIComponent(apiKey.trim());

  // 1. Ambil hanya model teks standar (kecualikan image, audio, tts, embedding, robotics)
  let candidateModels = ['gemini-3.8-flash', 'gemini-3.8-pro', 'gemini-3.0-flash', 'gemini-2.0-flash'];
  try {
    const listRes = await httpsRequest({
      hostname: host,
      path: `/v1beta/models?key=${cleanKey}`,
      method: 'GET'
    });

    if (listRes.statusCode === 200 && Array.isArray(listRes.data.models)) {
      const textModels = listRes.data.models
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => m.name.replace('models/', ''))
        .filter(name =>
          name.startsWith('gemini-') &&
          !name.includes('image') &&
          !name.includes('audio') &&
          !name.includes('tts') &&
          !name.includes('embedding') &&
          !name.includes('robotics') &&
          !name.includes('vision') &&
          !name.includes('computer')
        );

      if (textModels.length > 0) {
        // Urutkan agar model flash terbaru dicoba lebih dulu
        textModels.sort((a, b) => b.localeCompare(a));
        candidateModels = textModels;
      }
    }
  } catch (e) {}

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: text || 'Halo' }] }]
  });

  let lastError = 'Server AI sedang sibuk.';

  for (const model of candidateModels.slice(0, 6)) {
    try {
      const { statusCode, data } = await httpsRequest({
        hostname: host,
        path: `/v1beta/models/${model}:generateContent?key=${cleanKey}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, payload);

      if (statusCode === 200) {
        const candidate = Array.isArray(data.candidates) ? data.candidates.at(0) : null;
        const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
        // Gabungkan semua bagian teks (lewati bagian 'thought' internal jika ada)
        const replyText = parts
          .filter(p => typeof p.text === 'string' && !p.thought)
          .map(p => p.text)
          .join('\n')
          .trim();

        if (replyText) {
          return res.status(200).json({ reply: replyText });
        }
        // Jika model ini tidak mengembalikan teks, lanjut coba model berikutnya
        lastError = `Model ${model} tidak mengembalikan teks.`;
        continue;
      }

      lastError = data.error?.message || `Error HTTP ${statusCode}`;
      if (statusCode === 400 || statusCode === 401 || statusCode === 403) {
        break;
      }
    } catch (err) {
      lastError = err.message === 'TIMEOUT'
        ? 'Server AI terlalu lama merespons, coba ulangi.'
        : 'Koneksi ke Google gagal: ' + err.message;
    }
  }

  return res.status(503).json({ error: lastError });
};
