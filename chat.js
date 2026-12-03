// ============================================
// KODE JAVASCRIPT LENGKAP - TANYAAJA.ONLINE
// ============================================

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");

// URL API Backend Anda
const API_URL = "https://ai-backend-production-bc0a.up.railway.app/chat"; 

// Event listener saat form dikirim (user menekan tombol kirim / enter)
chatForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  const messageText = chatInput.value.trim();
  if (!messageText) return;

  // 1. Tampilkan pesan dari User ke layar
  appendMessage(messageText, "user");
  chatInput.value = "";
  chatInput.style.height = "auto"; // Reset tinggi textarea

  // 2. Tampilkan animasi "Sedang mengetik..." (Loading)
  const loadingId = appendLoadingMessage();

  try {
    // 3. Kirim pesan ke Backend AI
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message: messageText }),
    });

    const data = await response.json();
    
    // Ambil balasan dari AI (sesuaikan dengan struktur JSON dari backend Anda)
    // Biasanya data.reply atau data.message atau data.response
    const aiReply = data.reply || data.message || data.response || "Maaf, terjadi kesalahan pada respons AI.";

    // 4. Hapus pesan loading, lalu ganti dengan jawaban AI yang sudah diformat
    removeLoadingMessage(loadingId);
    appendMessage(aiReply, "ai", true); // true artinya format Markdown diaktifkan

  } catch (error) {
    console.error("Error:", error);
    removeLoadingMessage(loadingId);
    appendMessage("Maaf, gagal terhubung ke server AI.", "ai", false);
  }
});

// Fungsi untuk menampilkan pesan ke kotak chat
function appendMessage(text, sender, isMarkdown = false) {
  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", sender === "user" ? "user-message" : "ai-message");

  const textDiv = document.createElement("div");
  textDiv.classList.add("message-text");

  if (sender === "ai" && isMarkdown) {
    // Jika dari AI, ubah format Markdown (### dan **) menjadi HTML rapi
    textDiv.innerHTML = formatMarkdownToHtml(text);
  } else {
    // Jika dari user, tampilkan apa adanya (aman dari injeksi HTML)
    textDiv.textContent = text;
  }

  messageDiv.appendChild(textDiv);
  chatMessages.appendChild(messageDiv);

  // Otomatis scroll ke bawah mentok
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Fungsi untuk menampilkan animasi loading
function appendLoadingMessage() {
  const loadingDiv = document.createElement("div");
  loadingDiv.classList.add("message", "ai-message", "loading-message");
  
  const textDiv = document.createElement("div");
  textDiv.classList.add("message-text");
  textDiv.innerHTML = "<em>AI sedang mengetik...</em>";
  
  loadingDiv.appendChild(textDiv);
  chatMessages.appendChild(loadingDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  // Berikan ID unik sementara untuk menghapusnya nanti
  const loadingId = "loading-" + Date.now();
  loadingDiv.id = loadingId;
  return loadingId;
}

// Fungsi untuk menghapus pesan loading
function removeLoadingMessage(loadingId) {
  const loadingElement = document.getElementById(loadingId);
  if (loadingElement) {
    loadingElement.remove();
  }
}

// ====== FUNGSI UTAMA: UBAH MARKDOWN (## dan **) MENJADI HTML RAPI ======
function formatMarkdownToHtml(text) {
  if (!text) return "";

  // Amankan karakter HTML bawaan agar tidak error
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Ubah judul ### atau ## menjadi teks tebal berukuran besar
  html = html.replace(/^#{1,6}\s+(.*)$/gm, '<strong style="display:block; font-size:1.1em; margin-top:8px; margin-bottom:4px;">$1</strong>');

  // Ubah **teks** menjadi huruf tebal (bold)
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Ubah *teks* menjadi huruf miring (italic)
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

  // Ubah daftar poin (* atau -) menjadi titik
  html = html.replace(/^\s*[\*\-]\s+(.*)$/gm, '• $1');

  // Ubah baris baru (\n) menjadi <br> agar paragraf tersusun rapi ke bawah
  html = html.replace(/\n/g, '<br>');

  return html;
}
