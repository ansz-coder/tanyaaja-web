// ============================================
// CHAT AI — TEKS + GAMBAR + VIDEO (OPTIMIZED)
// ============================================

const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const chatMessages = document.getElementById("chatMessages");
const sendButton = document.getElementById("sendButton");
const attachButton = document.getElementById("attachButton");
const mediaInput = document.getElementById("mediaInput");

let selectedFiles = [];
let chatHistory = [];

if (chatForm && messageInput && chatMessages) {

  // ====== TOMBOL TAMBAH MEDIA ======
  if (attachButton && mediaInput) {
    attachButton.addEventListener("click", () => {
      mediaInput.click();
    });

    mediaInput.addEventListener("change", () => {
      selectedFiles = Array.from(mediaInput.files);
      renderMediaPreview();
    });
  }

  // ====== KIRIM PESAN ======
  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const text = messageInput.value.trim();

    if (!text && selectedFiles.length === 0) return;

    // Tampilkan pesan user + preview media
    addUserMessage(text, selectedFiles);

    // Ubah file menjadi base64 (kompres gambar otomatis jika terlalu besar)
    const media = [];

    for (const file of selectedFiles) {
      try {
        if (file.type.startsWith("image/")) {
          const compressedBase64 = await compressImageToBase64(file, 1024, 0.8);
          media.push({
            name: file.name,
            mimeType: "image/jpeg",
            data: compressedBase64
          });
         } else {
          if (file.size > 3 * 1024 * 1024) {
            addAiMessage("File " + file.name + " terlalu besar (maksimal 3 MB), dilewati.");
            continue;
          }
          const base64 = await fileToBase64(file);
          media.push({
            name: file.name,
            mimeType: file.type,
            data: base64
          });
        }
      } catch (error) {
        console.error("Gagal membaca file:", error);
      }
    }

    // Simpan HANYA teks ke riwayat agar ringan & tidak kena limit 4.5MB Vercel
    chatHistory.push({
      role: "user",
      text: text || "[Mengirim lampiran media]"
    });

    // Batasi riwayat di browser maksimal 12 pesan terakhir
    if (chatHistory.length > 12) {
      chatHistory = chatHistory.slice(-12);
      while (chatHistory.length && chatHistory[0].role !== "user") {
        chatHistory.shift();
      }
    }

    // Reset form
    messageInput.value = "";
    selectedFiles = [];
    if (mediaInput) mediaInput.value = "";
    renderMediaPreview();

    // Loading AI
    const loadingMessage = addAiMessage("Sedang mengetik...");

    if (sendButton) sendButton.disabled = true;

    // Batas waktu tunggu maksimal 55 detik di browser
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 55000);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: text,
          history: chatHistory,
          media: media
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      if (!response.ok) {
        const errMsg = data.error || `Gagal terhubung ke server (${response.status})`;
        loadingMessage.querySelector(".message-text").textContent = "Gangguan: " + errMsg;
        // Hapus pesan terakhir dari riwayat jika gagal agar tidak merusak urutan chat
        chatHistory.pop();
        return;
      }

      const reply = data.reply || "Maaf, AI tidak dapat menjawab saat ini.";

      // Render teks rapi dengan paragraf & huruf tebal
      loadingMessage.querySelector(".message-text").innerHTML = formatAiReply(reply);

      chatHistory.push({
        role: "ai",
        text: reply
      });

    } catch (error) {
      clearTimeout(timeoutId);
      console.error(error);
      chatHistory.pop();

      const errorText = error.name === "AbortError"
        ? "Gangguan: Waktu tunggu habis, silakan coba kirim ulang."
        : "Gangguan: Koneksi terputus (" + error.message + ")";

      loadingMessage.querySelector(".message-text").textContent = errorText;
    } finally {
      if (sendButton) sendButton.disabled = false;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  });

  // ====== KOMPRES GAMBAR OTOMATIS AGAR CEPAT DIUPLOAD ======
  function compressImageToBase64(file, maxWidth = 1024, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;

          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve(dataUrl.split(",")[1]);
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ====== FILE KE BASE64 ======
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        const base64 = result.split(",")[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

    // ====== RAPIKAN FORMAT TEKS JAWABAN AI ======
  function formatAiReply(rawText) {
    // 1. Amankan karakter HTML agar tidak merusak tampilan
    let safeText = rawText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // 2. Ubah judul ### atau ## di awal baris menjadi huruf tebal yang rapi
    safeText = safeText.replace(/^#{1,6}\s+(.*)$/gm, "<strong>$1</strong>");

    // 3. Ubah teks di antara **bintang ganda** menjadi huruf tebal
    safeText = safeText.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

    // 4. Ubah tanda bintang poin (* ) di awal baris menjadi titik bulat (• )
    safeText = safeText.replace(/^\*\s+/gm, "• ");

    // 5. Ubah baris baru menjadi <br>
    safeText = safeText.replace(/\n/g, "<br>");

    return safeText;
  }


  // ====== PESAN USER ======
  function addUserMessage(text, files = []) {
    const wrapper = document.createElement("div");
    wrapper.className = "message user";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (text) {
      const textElement = document.createElement("div");
      textElement.className = "message-text";
      textElement.textContent = text;
      bubble.appendChild(textElement);
    }

    files.forEach((file) => {
      const mediaUrl = URL.createObjectURL(file);

      if (file.type.startsWith("image/")) {
        const image = document.createElement("img");
        image.src = mediaUrl;
        image.alt = file.name;
        image.className = "chat-image";
        bubble.appendChild(image);
      }

      if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        video.src = mediaUrl;
        video.controls = true;
        video.className = "chat-video";
        bubble.appendChild(video);
      }
    });

    wrapper.appendChild(bubble);
    chatMessages.appendChild(wrapper);

    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // ====== PESAN AI ======
  function addAiMessage(text) {
    const wrapper = document.createElement("div");
    wrapper.className = "message assistant";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    const textElement = document.createElement("div");
    textElement.className = "message-text";
    textElement.textContent = text;

    bubble.appendChild(textElement);
    wrapper.appendChild(bubble);
    chatMessages.appendChild(wrapper);

    chatMessages.scrollTop = chatMessages.scrollHeight;

    return wrapper;
  }

  // ====== PREVIEW MEDIA ======
  function renderMediaPreview() {
    const oldPreview = document.getElementById("mediaPreview");

    if (oldPreview) oldPreview.remove();

    if (selectedFiles.length === 0) return;

    const previewBox = document.createElement("div");
    previewBox.id = "mediaPreview";
    previewBox.className = "media-preview";

    selectedFiles.forEach((file) => {
      const mediaUrl = URL.createObjectURL(file);

      if (file.type.startsWith("image/")) {
        const image = document.createElement("img");
        image.src = mediaUrl;
        image.alt = file.name;
        image.className = "preview-image";
        previewBox.appendChild(image);
      }

      if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        video.src = mediaUrl;
        video.controls = true;
        video.className = "preview-video";
        previewBox.appendChild(video);
      }
    });

    chatForm.insertBefore(previewBox, messageInput);
  }
}
