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
    req.setTimeout(8000, () => {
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

  // 1. Ambil daftar model aktif yang mendukung generateContent di akun Anda
  let candidateModels = ['gemini-3.8-flash', 'gemini-4-hydrogen'];
  try {
    const listRes = await httpsRequest({
      hostname: host,
      path: `/v1beta/models?key=${cleanKey}`,
      method: 'GET'
    });

    if (listRes.statusCode === 200 && Array.isArray(listRes.data.models)) {
      const validModels = listRes.data.models
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => m.name.replace('models/', ''))
        .filter(name => name.includes('flash') || name.includes('hydrogen') || name.includes('gemini'));

      if (validModels.length > 0) {
        // Prioritaskan model lite / cepat terlebih dahulu agar tidak antre di model yang penuh
        validModels.sort((a, b) => (a.includes('lite') ? -1 : 1));
        candidateModels = validModels;
      }
    }
  } catch (e) {
    // Jika gagal ambil daftar, gunakan daftar cadangan
  }

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: text || 'Halo' }] }]
  });

  let lastError = 'Server AI sedang sibuk.';

  // 2. Coba model satu per satu sampai berhasil
  for (const model of candidateModels.slice(0, 5)) {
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
        const candidate = data.candidates && data.candidates[0];
        const part = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0];
        const reply = (part && part.text) || 'Maaf, tidak ada jawaban.';
        return res.status(200).json({ reply });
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
