const https = require('https');

function callGemini(model, payload, apiKey) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    const request = https.request(options, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve({ statusCode: response.statusCode, data });
        } catch (err) {
          reject(new Error('Gagal membaca balasan AI: ' + err.message));
        }
      });
    });

    request.setTimeout(8500, () => {
      request.destroy();
      reject(new Error('TIMEOUT'));
    });

    request.on('error', (err) => reject(err));
    request.write(payload);
    request.end();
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

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: text || 'Halo' }] }]
  });

  // Daftar urutan model: mencoba yang utama dulu, lalu cadangan jika sibuk
  const models = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.8-flash-lite'];
  let lastError = 'Server AI sedang sibuk.';

  for (const model of models) {
    try {
      const { statusCode, data } = await callGemini(model, payload, apiKey);

      if (statusCode === 200) {
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'Maaf, tidak ada jawaban.';
        return res.status(200).json({ reply });
      }

      lastError = data.error?.message || `Error HTTP ${statusCode}`;
      // Jika bukan error sibuk/limit (503/429), hentikan percobaan
      if (statusCode !== 503 && statusCode !== 429) {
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
