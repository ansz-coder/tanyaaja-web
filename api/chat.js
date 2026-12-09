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
    req.setTimeout(55000, () => {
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

  const { text, history, media } = req.body || {};
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY belum dipasang di Vercel' });
  }

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const cleanKey = encodeURIComponent(apiKey.trim());

  // Urutan model tercepat di posisi pertama
  const candidateModels = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash'
  ];

  const mediaParts = Array.isArray(media)
    ? media
        .filter(f => f && f.data && f.mimeType)
        .map(f => ({ inlineData: { mimeType: f.mimeType, data: f.data } }))
    : [];

  let contents = [];

  if (Array.isArray(history) && history.length > 0) {
    // Batasi maksimal 12 pesan terakhir agar tetap ringan dan cepat
    const recentHistory = history.slice(-12);
    contents = recentHistory.map(item => ({
      role: item.role === 'ai' ? 'model' : 'user',
      parts: [{ text: item.text || ' ' }]
    }));
  } else {
    contents = [{ role: 'user', parts: [{ text: text || 'Halo' }] }];
  }

  if (mediaParts.length > 0) {
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === 'user') {
        contents[i].parts.push(...mediaParts);
        break;
      }
    }
  }

  // Matikan jeda thinking agar balasan instan
  const payload = JSON.stringify({
    contents,
    generationConfig: {
      thinkingConfig: { thinkingBudget: 0 }
    }
  });

  let lastError = 'Server AI sedang sibuk.';

  for (const model of candidateModels) {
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
        const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
        const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
        const replyText = parts
          .filter(p => typeof p.text === 'string' && !p.thought)
          .map(p => p.text)
          .join('\n')
          .trim();

        if (replyText) {
          return res.status(200).json({ reply: replyText });
        }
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
