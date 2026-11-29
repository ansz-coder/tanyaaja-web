const https = require('https');

function callInteractionsAPI(model, text, apiKey) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      input: text || 'Halo'
    });

    const options = {
      hostname: ['generativelanguage', 'googleapis', 'com'].join('.'),
      path: '/v1beta/interactions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
        'Api-Revision': '2026-05-20',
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

    request.setTimeout(9000, () => {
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

  const models = ['gemini-4-hydrogen', 'gemini-3.8-flash'];
  let lastError = 'Server AI sedang sibuk.';

  for (const model of models) {
    try {
      const { statusCode, data } = await callInteractionsAPI(model, text, apiKey);

      if (statusCode === 200 && Array.isArray(data.steps)) {
        const modelStep = [...data.steps].reverse().find(s => s.type === 'model_output');
        const textBlock = modelStep?.content?.find(c => c.type === 'text');
        const reply = textBlock?.text || 'Maaf, tidak ada jawaban.';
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
