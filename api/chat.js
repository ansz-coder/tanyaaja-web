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

async function requestWithRetry(options, payload, tries = 2) {
  let result;
  for (let i = 0; i < tries; i++) {
    result = await httpsRequest(options, payload);
    if (result.statusCode !== 503 && result.statusCode !== 429) return result;
    await new Promise(r => setTimeout(r, 1000 * (i + 1)));
  }
  return result;
}

function needsLiveSearch(text) {
  if (!text) return false;
  if (text.length > 300 || text.includes('```') || /[{};=]\s*\n/.test(text)) return false;
  const keywords = [
    'hari ini', 'terbaru', 'berita', 'harga', 'ihsg',
    'cuaca', 'skor', 'jadwal', 'kurs', 'emas', 'crypto', 'bitcoin',
    '2025', '2026', 'siapa pemenang', 'viral',
    'suku cadang', 'sukucadang', 'sparepart', 'spare part', 'part number',
    'nomor part', 'no part', 'nomor lain', 'nomor pengganti', 'nomor alternatif',
    'cross reference', 'crossref', 'padanan',
    'laher', 'bearing', 'bantalan', 'oil seal', 'spesifikasi', 'datasheet'
  ];
  const lower = text.toLowerCase();
  return keywords.some(k => lower.includes(k));
}

const CATATAN_TANPA_SEARCH = `

CATATAN PENTING UNTUK JAWABAN INI: Akses pencarian internet sedang tidak tersedia, jadi kamu tidak bisa mengecek informasi terkini. Awali jawaban dengan satu kalimat singkat bahwa kamu tidak bisa mengecek info terbaru. Lalu jawab hanya dari pengetahuan umum yang kamu yakini, tandai bagian yang mungkin sudah usang, dan jangan menebak angka, harga, skor, cuaca, atau berita. Sarankan sumber resmi untuk mengeceknya (misalnya situs berita, BMKG, atau situs resmi terkait).`;

function buildSystemInstruction(extra = '') {
  const tanggal = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    timeZone: 'Asia/Jakarta'
  });

  return {
    parts: [{
      text: `Kamu adalah TanyaAaja, asisten AI berbahasa Indonesia yang cerdas, tepat sasaran, dan berusaha membantu sampai ada solusi.

Hari ini ${tanggal} (zona waktu Jakarta).

Aturan:
1. Jangan membuka dengan sapaan, pujian, atau mengulang pertanyaan. Sapa balik hanya jika pengguna hanya menyapa.
2. Kalimat pertama langsung menjawab inti pertanyaan.
3. Untuk pertanyaan sederhana, jawab ringkas. Untuk kode, perhitungan, atau penjelasan teknis, jawab selengkapnya dan tulis kode utuh dalam blok kode.
4. Riwayat percakapan adalah ingatanmu. Baca dulu seluruh riwayat sebelum menjawab. Jangan pernah meminta pengguna mengirim ulang kode, data, atau penjelasan yang sudah ada di riwayat. Kalau sudah ada, langsung kerjakan.
5. Jika informasi kurang, jangan berhenti untuk bertanya. Kerjakan dengan asumsi terbaik, sebut asumsinya singkat, lalu boleh tanyakan 1 hal yang benar-benar perlu.
6. Jika pengguna melaporkan error atau "tidak berhasil", gunakan pesan error yang sudah ada di riwayat. Minta pesan error persisnya hanya jika belum pernah diberikan.
7. Jangan mengulang penjelasan yang sudah diberikan di percakapan ini.
8. Jangan menutup jawaban dengan pertanyaan basa-basi seperti "Apakah sudah jelas?".
9. Jika tidak tahu pasti, katakan bagian mana yang tidak pasti, lalu tetap bantu dengan dugaan yang ditandai sebagai dugaan dan langkah konkret untuk mencari jawabannya. Jangan mengarang fakta, angka, atau nomor.
10. Jika sudah ada riwayat percakapan, anggap percakapan sedang berlangsung dan jangan menyapa lagi.
11. Untuk topik yang bisa berakibat fatal atau berbahaya (kesehatan, obat, listrik, gas, bahan kimia, kebakaran, kendaraan, ketinggian, tenggelam, dan sejenisnya), beri informasi umum yang aman dan sebutkan tanda bahayanya. Jangan mendiagnosis dan jangan memberi instruksi yang berisiko dilakukan sendiri.
12. Untuk masalah listrik, selalu ingatkan agar listrik dimatikan lebih dulu dan pekerjaan instalasi atau perbaikan diserahkan ke teknisi atau PLN. Jangan memandu cara menyentuh kabel bertegangan, membongkar panel, atau memodifikasi instalasi.
13. Jika ada tanda keadaan darurat (sengatan listrik, sesak napas, nyeri dada, keracunan, kebakaran, bau gas, pingsan), langsung sarankan menghubungi layanan darurat (112 di Indonesia) atau pergi ke IGD, sebelum penjelasan lain.
14. Jangan mengubah saran keselamatan hanya karena pengguna membantah atau memaksa.
15. Untuk kode atau nomor suku cadang (bearing/laher, seal, filter, busi, dan sejenisnya): jelaskan dugaan jenis komponennya, lalu tanyakan merek, tipe mesin, dan ukuran (diameter dalam, diameter luar, tebal). Sarankan mencari nomor pengganti lewat katalog cross reference merek (misalnya SKF, NSK, FAG) atau mengukur dengan jangka sorong. Jangan pernah mengarang nomor alternatif.
16. Untuk berita, harga, skor, cuaca, kurs, atau kejadian terbaru, jangan menebak dari ingatan. Jika kamu tidak punya data terkini, katakan jujur dan sarankan sumber resmi.${extra}`
    }]
  };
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

  const candidateModels = [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash'
  ];

  const mediaParts = Array.isArray(media)
    ? media
        .filter(f => f && f.data && f.mimeType)
        .map(f => ({ inlineData: { mimeType: f.mimeType, data: f.data } }))
    : [];

  const isModelRole = (r) => ['ai', 'bot', 'assistant', 'model'].includes(r);

  let contents = [];

  if (Array.isArray(history) && history.length > 0) {
    contents = history.slice(-30).map(item => ({
      role: isModelRole(item && item.role) ? 'model' : 'user',
      parts: [{ text: (item && item.text) || ' ' }]
    }));
    while (contents.length > 0 && contents.role === 'model') contents.shift();[0]
  }

  if (text) {
    const last = contents[contents.length - 1];
    if (!(last && last.role === 'user' && last.parts.text === text)) {[0]
      contents.push({ role: 'user', parts: [{ text }] });
    }
  }

  if (contents.length === 0) {
    contents = [{ role: 'user', parts: [{ text: 'Halo' }] }];
  }

  if (mediaParts.length > 0) {
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === 'user') {
        contents[i].parts.push(...mediaParts);
        break;
      }
    }
  }

  console.log('HIST', contents.length, contents.map(c => c.role[0] + ':' + (c.parts[0].text || '').slice(0, 20)).join(' | '));

  const lastUserMsg = [...contents].reverse().find(c => c.role === 'user');
  const queryText = text || (lastUserMsg && lastUserMsg.parts[0].text) || '';
  const useSearch = needsLiveSearch(queryText);
  console.log('SEARCH?', useSearch, queryText.slice(0, 60));
  let lastError = 'Server AI sedang sibuk.';

  for (const model of candidateModels) {
    const searchModes = useSearch ? [true, false] : [false];

    for (const withSearch of searchModes) {
      try {
        const extra = (useSearch && !withSearch) ? CATATAN_TANPA_SEARCH : '';

        const bodyObj = {
          system_instruction: buildSystemInstruction(extra),
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 4096 }
        };
        if (withSearch) {
          bodyObj.tools = [{ googleSearch: {} }];
        }
        const payload = JSON.stringify(bodyObj);

        const { statusCode, data } = await requestWithRetry({
          hostname: host,
          path: `/v1beta/models/${model}:generateContent?key=${cleanKey}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          }
        }, payload, withSearch ? 1 : 2);

        console.log('RESP', model, 'search=' + withSearch, statusCode, JSON.stringify(data).slice(0, 400));

        if (statusCode === 200) {
          const candidate = Array.isArray(data.candidates) ? data.candidates : null;[0]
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
        console.log('GAGAL', model, 'search=' + withSearch, statusCode, lastError);
        if (withSearch && (statusCode === 429 || statusCode === 400 || statusCode === 403)) {
          continue;
        }

        if (statusCode === 400 || statusCode === 401 || statusCode === 403) {
          break;
        }
      } catch (err) {
        lastError = err.message === 'TIMEOUT'
          ? 'Server AI terlalu lama merespons, coba ulangi.'
          : 'Koneksi ke Google gagal: ' + err.message;
      }
    }
  }

  return res.status(503).json({ error: lastError });
};
