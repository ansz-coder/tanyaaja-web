const https = require('https');

function httpsRequest(options, payload = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let body = '';

      res.on('data', (chunk) => {
        body += chunk;
      });

      res.on('end', () => {
        try {
          resolve({
            statusCode: res.statusCode,
            data: JSON.parse(body)
          });
        } catch (err) {
          reject(new Error('Format respons tidak valid'));
        }
      });
    });

    req.setTimeout(30000, () => {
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
    return res.status(500).json({
      error: 'GEMINI_API_KEY belum dipasang di Vercel'
    });
  }

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const cleanKey = encodeURIComponent(apiKey.trim());

  let candidateModels = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-1.5-pro'
  ];

  try {
    const listRes = await httpsRequest({
      hostname: host,
      path: `/v1beta/models?key=${cleanKey}`,
      method: 'GET'
    });

    if (
      listRes.statusCode === 200 &&
      Array.isArray(listRes.data.models)
    ) {
      const availableModels = listRes.data.models
        .filter(
          (model) =>
            Array.isArray(model.supportedGenerationMethods) &&
            model.supportedGenerationMethods.includes('generateContent')
        )
        .map((model) => model.name.replace('models/', ''))
        .filter(
          (name) =>
            name.startsWith('gemini-') &&
            !name.includes('image') &&
            !name.includes('audio') &&
            !name.includes('tts') &&
            !name.includes('embedding') &&
            !name.includes('robotics') &&
            !name.includes('vision') &&
            !name.includes('computer')
        );

      if (availableModels.length > 0) {
        candidateModels = availableModels;
      }
    }
  } catch (error) {
    // Jika gagal mengambil daftar model, pakai daftar default
  }

  // ====== SUSUN RIWAYAT + MEDIA ======
  const contents = [];

  if (Array.isArray(history) && history.length > 0) {
    history.forEach((item) => {
      const parts = [];

      if (item.text) {
        parts.push({ text: item.text });
      }

      // Media hanya dikirim untuk pesan user terakhir,
      // agar payload tidak terlalu besar
      if (
        item.role === 'user' &&
        Array.isArray(item.media) &&
        item.media.length > 0
      ) {
        item.media.forEach((file) => {
          if (file.data && file.mimeType) {
            parts.push({
              inlineData: {
                mimeType: file.mimeType,
                data: file.data
              }
            });
          }
        });
      }

      if (parts.length > 0) {
        contents.push({
          role: item.role === 'ai' ? 'model' : 'user',
          parts
        });
      }
    });
  }

  // Jika belum ada history, buat pesan baru
  if (contents.length === 0) {
    const parts = [];

    if (text) {
      parts.push({ text });
    }

    if (Array.isArray(media)) {
      media.forEach((file) => {
        if (file.data && file.mimeType) {
          parts.push({
            inlineData: {
              mimeType: file.mimeType,
              data: file.data
            }
          });
        }
      });
    }

    if (parts.length === 0) {
      parts.push({ text: 'Halo' });
    }

    contents.push({
      role: 'user',
      parts
    });
  }

  const payload = JSON.stringify({ contents });

  let lastError = 'Server AI sedang sibuk.';

  for (const model of candidateModels.slice(0, 6)) {
    try {
      const { statusCode, data } = await httpsRequest(
        {
          hostname: host,
          path: `/v1beta/models/${model}:generateContent?key=${cleanKey}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          }
        },
        payload
      );

      if (statusCode === 200) {
        const candidate = Array.isArray(data.candidates)
          ? data.candidates[0]
          : null;

        const parts = Array.isArray(candidate?.content?.parts)
          ? candidate.content.parts
          : [];

        const replyText = parts
          .filter(
            (part) =>
              typeof part.text === 'string' &&
              !part.thought
          )
          .map((part) => part.text)
          .join('\n')
          .trim();

        if (replyText) {
          return res.status(200).json({ reply: replyText });
        }

        lastError = `Model ${model} tidak mengembalikan teks.`;
        continue;
      }

      lastError = data.error?.message || `Error HTTP ${statusCode}`;

      if (
        statusCode === 400 ||
        statusCode === 401 ||
        statusCode === 403
      ) {
        break;
      }

    } catch (error) {
      lastError =
        error.message === 'TIMEOUT'
          ? 'Server AI terlalu lama merespons, coba ulangi.'
          : 'Koneksi ke Google gagal: ' + error.message;
    }
  }

  return res.status(503).json({ error: lastError });
};
