// ============================================
// KODE JAVASCRIPT BARU (MENGGUNAKAN MARKED.JS)
// ============================================

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");

const API_URL = "https://ai-backend-production-bc0a.up.railway.app/chat"; 

chatForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  const messageText = chatInput.value.trim();
  if (!messageText) return;

  appendMessage(messageText, "user");
  chatInput.value = "";
  chatInput.style.height = "auto";

  const loadingId = appendLoadingMessage();

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: messageText }),
    });

    const data = await response.json();
    const aiReply = data.reply || data.message || data.response || "Maaf, terjadi kesalahan.";

    removeLoadingMessage(loadingId);
    appendMessage(aiReply, "ai", true);

  } catch (error) {
    console.error("Error:", error);
    removeLoadingMessage(loadingId);
    appendMessage("Maaf, gagal terhubung ke server AI.", "ai", false);
  }
});

function appendMessage(text, sender, isMarkdown = false) {
  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", sender === "user" ? "user-message" : "ai-message");

  const textDiv = document.createElement("div");
  textDiv.classList.add("message-text");

  if (sender === "ai" && isMarkdown) {
    // Menggunakan library marked.js untuk mengubah markdown menjadi HTML rapi
    // Pastikan internet aktif agar script marked.js terbaca
    if (typeof marked !== 'undefined') {
      textDiv.innerHTML = marked.parse(text);
    } else {
      textDiv.textContent = text; // Cadangan jika library gagal dimuat
    }
  } else {
    textDiv.textContent = text;
  }

  messageDiv.appendChild(textDiv);
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendLoadingMessage() {
  const loadingDiv = document.createElement("div");
  loadingDiv.classList.add("message", "ai-message", "loading-message");
  const textDiv = document.createElement("div");
  textDiv.classList.add("message-text");
  textDiv.innerHTML = "<em>AI sedang mengetik...</em>";
  loadingDiv.appendChild(textDiv);
  chatMessages.appendChild(loadingDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  const loadingId = "loading-" + Date.now();
  loadingDiv.id = loadingId;
  return loadingId;
}

function removeLoadingMessage(loadingId) {
  const loadingElement = document.getElementById(loadingId);
  if (loadingElement) loadingElement.remove();
}
```

---

### Langkah 2: Tambahkan Library `Marked.js` ke file HTML Anda
Agar kode di atas berfungsi, buka file **`index.html`** Anda. Cari bagian tag `<head>` atau tepat sebelum penutup tag `</body>`, lalu tempelkan baris kode ini:

```html
<!-- Tambahkan baris ini di dalam file HTML Anda -->
<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
