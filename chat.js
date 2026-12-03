
// ============================================
// CHAT AI — TEKS + GAMBAR + VIDEO
// ============================================

const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const chatMessages = document.getElementById("chatMessages");
const sendButton = document.getElementById("sendButton");
const attachButton = document.getElementById("attachButton");
const mediaInput = document.getElementById("mediaInput");

let selectedFiles = [];
let chatHistory = [];

// ====== MENGUBAH MARKDOWN MENJADI TULISAN TEBAL (TANPA SIMBOL) ======
function formatMarkdownToHtml(text) {
  if (!text) return "";

  // Amankan karakter HTML bawaan agar tidak merusak tampilan
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Ubah judul ### atau ## menjadi tulisan tebal berukuran besar (tanpa simbol pagar)
  html = html.replace(/^#{1,6}\s+(.*)$/gm, '<strong style="display:block; font-size:1.1em; margin-top:8px; margin-bottom:4px;">$1</strong>');

  // Ubah **teks** menjadi huruf tebal (bold) tanpa menampilkan tanda bintang
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Ubah *teks* menjadi huruf miring (italic) tanpa menampilkan tanda bintang
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

  // Ubah daftar poin (* item atau - item) menjadi simbol peluru •
  html = html.replace(/^\s*[\*\-]\s+(.*)$/gm, '• $1');

  // Ubah baris baru menjadi <br> agar paragraf rapi
  html = html.replace(/\n/g, '<br>');

  return html;
}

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

    // Ubah file menjadi base64
    const media = [];

    for (const file of selectedFiles) {
      try {
        const base64 = await fileToBase64(file);

        media.push({
          name: file.name,
          mimeType: file.type,
          data: base64
        });

      } catch (error) {
        console.error("Gagal membaca file:", error);
      }
    }

    // Simpan ke riwayat
    chatHistory.push({
      role: "user",
      text: text,
      media: media
    });

    // Reset form
    messageInput.value = "";
    selectedFiles = [];
    mediaInput.value = "";
    renderMediaPreview();

    // Loading AI
    const loadingMessage = addAiMessage("Sedang mengetik...");

    if (sendButton) sendButton.disabled = true;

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
        })
      });

      const data = await response.json();

      const reply = data.reply || data.error || "Maaf, AI tidak dapat menjawab saat ini.";

      // Render jawaban menggunakan format HTML yang sudah dibersihkan
      loadingMessage.querySelector(".message-text").innerHTML = formatMarkdownToHtml(reply);

      chatHistory.push({
        role: "ai",
        text: reply
      });

    } catch (error) {
      console.error(error);

      loadingMessage.querySelector(".message-text").textContent =
        "Terjadi kesalahan saat menghubungi AI.";
    } finally {
      if (sendButton) sendButton.disabled = false;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  });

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
