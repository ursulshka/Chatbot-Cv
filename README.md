# İlkim Dinç — Chatbot'lu CV Sitesi

Kişisel CV sitesi. Sağ alttaki asistan, ziyaretçilerin sorularını Google Gemini ile **sadece CV bilgilerine dayanarak** cevaplar.

## Yapı

```
server.js        → Node.js sunucusu (ek paket yok) + /api/chat (Gemini)
data/cv.json     → Tüm CV bilgileri (site ve chatbot buradan okur)
public/          → index.html, style.css, script.js
```

CV'de bir şeyi değiştirmek için sadece `data/cv.json` dosyasını düzenlemek yeterli.

## Yerelde çalıştırma

```bash
GEMINI_API_KEY=anahtarınız npm start
# http://localhost:3000
```

## Render'a yükleme

1. Bu dosyaları bir GitHub deposuna yükleyin.
2. render.com → **New → Web Service** → depoyu seçin.
3. Ayarlar:
   - Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
4. **Environment Variables** bölümüne ekleyin:
   - `GEMINI_API_KEY` = Google AI Studio'dan aldığınız anahtar
5. **Deploy** → birkaç dakika sonra `https://....onrender.com` linki hazır.

İsteğe bağlı: `GEMINI_MODEL` değişkeniyle farklı bir Gemini modeli seçilebilir (varsayılan: `gemini-flash-latest`).

> API anahtarı asla koda veya GitHub'a yazılmaz; sadece Render'daki ortam değişkeninde durur.
