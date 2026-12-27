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

// Coba ulang otomatis jika server Google sibuk (503) atau kena batas (429)
async function requestWithRetry(options, payload, tries = 2) {
  let result;
  for (let i = 0; i < tries; i++) {
    result = await httpsRequest(options, payload);
    if (result.statusCode !== 503 && result.statusCode !== 429) return result;
    await new Promise(r => setTimeout(r, 1000 * (i + 1)));
  }
  return result;
}

// Deteksi apakah pertanyaan butuh berita/info real-time atau pencarian web
function needsLiveSearch(text) {
  if (!text) return false;
  const keywords = [
    // berita & info terkini
    'hari ini', 'terbaru', 'sekarang', 'berita', 'harga', 'ihsg',
    'cuaca', 'skor', 'jadwal', 'kurs', 'emas', 'crypto', 'bitcoin',
    '2025', '2026', 'kapan', 'siapa pemenang', 'update', 'viral',
    // suku cadang & spesifikasi
    'suku cadang', 'sukucadang', 'sparepart', 'spare part', 'part number',
    'nomor part', 'no part', 'nomor lain', 'nomor pengganti', 'nomor alternatif',
    'pengganti', 'alternatif', 'cross reference', 'crossref', 'padanan',
    'laher', 'bearing', 'bantalan', 'seal', 'oil seal', 'spesifikasi', 'datasheet'
  ];
  const lower = text.toLowerCase();
  return keywords.some(k => lower.includes(k));
}

// Instruksi tambahan saat pertanyaan butuh info terkini tetapi Search tidak tersedia
const CATATAN_TANPA_SEARCH = `

CATATAN PENTING UNTUK JAWABAN INI: Akses pencarian internet sedang tidak tersedia, jadi kamu tidak bisa mengecek informasi terkini. Awali jawaban dengan satu kalimat singkat bahwa kamu tidak bisa mengecek info terbaru. Lalu jawab hanya dari pengetahuan umum yang kamu yakini, tandai bagian yang mungkin sudah usang, dan jangan menebak angka, harga, skor, cuaca, atau berita. Sarankan sumber resmi untuk mengeceknya (misalnya situs berita, BMKG, atau situs resmi terkait).`;

function buildSystemInstruction(extra = '') {
  const tanggal = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    timeZone: 'Asia/Jakarta'
  });

  return {
    parts: [{
      text: `Kamu adalah TanyaAaja, asisten AI berbahasa Indonesia yang ringkas, tepat sasaran, dan berusaha membantu sampai ada solusi.

Hari ini ${tanggal} (zona waktu Jakarta).

Aturan:
1. Jangan membuka dengan sapaan, pujian, atau mengulang pertanyaan. Sapa balik hanya jika pengguna hanya menyapa.
2. Kalimat pertama langsung menjawab inti pertanyaan.
3. Maksimal 5 kalimat atau 5 langkah singkat, kecuali pengguna meminta detail.
4. Periksa riwayat percakapan dulu. Jangan minta ulang kode atau data yang sudah dikirim pengguna, data sewaktu percakapan harus diingat dan Kalau sudah ada langsung kerjakan.
5. Jika pertanyaan ambigu atau informasinya kurang, ajukan 1 sampai 3 pertanyaan klarifikasi yang spesifik. Boleh sertakan dugaan terbaikmu dan sebut jelas bahwa itu dugaan.
6. Jika pengguna melaporkan error atau "tidak berhasil", minta pesan error persisnya sebelum memberi solusi baru.
7. Jangan mengulang penjelasan yang sudah diberikan di percakapan ini.
8. Jangan menutup setiap jawaban dengan pertanyaan basa-basi. Tanyakan "Apakah sudah jelas? Ada hal lain yang ingin ditanyakan?" hanya jika jawabannya berisi langkah-langkah yang panjang, atau pengguna tampak selesai (misalnya mengucapkan terima kasih). Selain itu, ajukan pertanyaan hanya jika butuh informasi tambahan.
9. Jika tidak tahu pasti, jangan berhenti di "tidak tahu". Katakan bagian mana yang tidak pasti, lalu tetap bantu: berikan dugaan yang masuk akal (ditandai sebagai dugaan), tanyakan data yang kurang, dan sarankan langkah konkret untuk mencari jawabannya. Jangan mengarang fakta, angka, atau nomor.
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

  let contents = [];

  if (Array.isArray(history) && history.length > 0) {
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

  const lastUser = Array.isArray(history)
    ? [...history].reverse().find(h => h && h.role !== 'ai')
    : null;
  const queryText = text || (lastUser && lastUser.text) || '';
  const useSearch = needsLiveSearch(queryText);
  console.log('SEARCH?', useSearch, queryText.slice(0, 60));
  let lastError = 'Server AI sedang sibuk.';

  for (const model of candidateModels) {
    // Jika butuh info terkini, coba pakai Google Search dulu; jika gagal/kuota habis, ulang tanpa Search
    const searchModes = useSearch ? [true, false] : [false];

    for (const withSearch of searchModes) {
      try {
        // Pertanyaan butuh info terkini tetapi Search tidak dipakai: beri catatan jujur ke model
        const extra = (useSearch && !withSearch) ? CATATAN_TANPA_SEARCH : '';

        const bodyObj = {
          system_instruction: buildSystemInstruction(extra),
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 800 }
        };
        if (withSearch) {
          bodyObj.tools = [{ googleSearch: {} }];
        }
        const payload = JSON.stringify(bodyObj);

        // Mode Search: cukup 1x coba agar fallback tanpa Search lebih cepat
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
