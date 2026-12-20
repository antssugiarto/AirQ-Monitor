<div align="center">

# AirQ Monitor

**Sistem Pemantauan Kualitas Udara dan Rekomendasi Mitigasi Berbasis IoT**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![ESP8266](https://img.shields.io/badge/ESP8266-NodeMCU_V3-E7352C?logo=espressif&logoColor=white)](https://www.espressif.com)

</div>

---

## Ringkasan

AirQ Monitor memantau kadar partikel debu halus (**PM2.5**) dan karbon monoksida (**CO**) secara waktu nyata di lapangan, lalu mengubah angka mentah sensor menjadi skor dan kategori kualitas udara (**Fuzzy Logic Mamdani**) serta panduan langkah perlindungan diri (**Generative AI**) sesuai standar **ISPU Permen LHK No. 14 Tahun 2020**.

**Fitur Utama:**
- **Pemantauan Dua Mode** — Mode **Waktu Nyata** (tiap 5 detik) dan mode **Regulasi** (rata-rata bergerak 24 jam tiap 1 jam).
- **Fuzzy Logic Mamdani** — Menentukan skor (`0–500`), kategori ISPU, dan polutan dominan dari 25 aturan inferensi dengan defuzzifikasi *Centroid*.
- **Rekomendasi Mitigasi AI** — Menyusun ringkasan kondisi, anjuran untuk 5 profil pengguna (*Umum, Anak-anak, Lansia, Ibu Hamil, Asma*), dan 4 protokol perlindungan tanpa mengubah nilai dari server.
- **Cache & Cadangan Berlapis** — Menggunakan `recommendation_cache`, pengalihan otomatis Gemini ke Groq, serta rekomendasi cadangan resmi Permen LHK No. 14 Tahun 2020.
- **Panel Publik & Administrasi** — Peta lokasi, grafik tren (`5s`–`1d`), notifikasi Web Push, Email, Telegram, dan ekspor data CSV.

---

## Arsitektur Proyek

```text
AirQ-Monitor/
├── hardware/
│   └── perangkat/perangkat.ino   → Firmware NodeMCU V3 ESP8266 (ADS1115, Sharp GP2Y1010AU0F, MQ-7)
│
├── app/                          → Next.js 16 (App Router) — UI & API Routes
│   ├── (public)/                 → Halaman publik & detail rekomendasi mitigasi
│   ├── admin/                    → Panel administrasi (beranda, lokasi, perangkat, profil)
│   ├── login/                    → Autentikasi & manajemen akun admin
│   └── api/                      → Endpoint telemetri, AI, riwayat grafik, push, & ekspor CSV
│
├── components/                   → Komponen antarmuka (peta Leaflet, grafik ECharts, UI)
├── services/                     → Logika utama (telemetri sensor, AI Gemini/Groq, notifikasi, realtime)
├── repositories/                 → Akses langsung tabel database Supabase
├── lib/
│   ├── fuzzy/                    → Implementasi Fuzzy Logic Mamdani (membership, rules, centroid)
│   ├── ispu/                     → Rumus ISPU resmi Permen LHK No. 14/2020 (pembanding)
│   ├── constants/                → Pedoman baku Permen LHK & rekomendasi cadangan
│   ├── server/                   → Pemuat data awal sisi server (SSR)
│   └── supabase/                 → Koneksi Supabase (admin, server, client)
│
├── supabase/
│   ├── migrations/               → Skrip SQL pembuatan 8 tabel, RLS, dan Realtime
│   └── seed.sql                  → Data awal lokasi dan perangkat simulasi
│
└── types/                        → Definisi tipe data TypeScript global
```

---

## Cara Kerja Sistem

```text
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Sensor Lapangan │ ──→ │  NodeMCU ESP8266 │ ──→ │  Server Next.js  │ ──→ │  Supabase DB     │
│  Sharp & MQ-7    │     │  Kirim JSON 5s   │     │  Fuzzy Mamdani   │     │  Simpan & Cache  │
└──────────────────┘     └──────────────────┘     └──────────────────┘     └──────────────────┘
                                                           │
                          ┌────────────────────────────────┘
                          ▼
                   ┌──────────────────┐     ┌──────────────────┐
                   │  Generative AI   │ ──→ │  Web & Notifikasi│
                   │  Gemini → Groq   │     │  Publik & Admin  │
                   │  → Cadangan ISPU │     │  Push/Email/Tele │
                   └──────────────────┘     └──────────────────┘
```

1. **Akuisisi Sensor** — Sensor Sharp GP2Y1010AU0F (PM2.5) dan MQ-7 (CO) dibaca melalui ADS1115 setiap 1 detik setelah stabilisasi awal 60 detik, lalu dikirim dalam format JSON ke server setiap 5 detik.
2. **Evaluasi Fuzzy** — Server menghitung skor, kategori, dan polutan dominan menggunakan *Fuzzy Logic Mamdani* (waktu nyata dan siklus regulasi rata-rata 24 jam).
3. **Rekomendasi AI** — Server mengecek `recommendation_cache` lebih dulu; jika belum ada, permintaan dikirim ke Gemini (atau Groq jika gagal) dengan batasan *prompt* ketat.
4. **Visualisasi & Peringatan** — Panel publik menampilkan pembaruan *real-time*, sedangkan panel admin menerima log notifikasi dan mengelola perangkat serta lokasi.

---

## Cara Menjalankan

### Prasyarat

- [Node.js](https://nodejs.org/) v20+ (kompatibel hingga v24)
- Proyek [Supabase](https://supabase.com/) aktif
- API Key [Google Gemini](https://aistudio.google.com/) dan [Groq](https://console.groq.com/)
- *(Opsional untuk upload hardware)* Arduino IDE, driver CH340, dan board package `esp8266`

### 1. Clone Repositori

```bash
git clone https://github.com/antssugiarto/AirQ-Monitor.git
cd AirQ-Monitor
```

### 2. Setup Database Supabase

Jalankan file SQL di `supabase/migrations/` secara berurutan (dari `20240101000000` hingga `20241127000000`) pada **SQL Editor** Supabase, lalu jalankan `supabase/seed.sql` jika perlu data awal.

### 3. Konfigurasi Lingkungan & Jalankan Web

Salin `.env.example` menjadi `.env.local` dan isi kredensial Anda (`Supabase`, `Gemini`, `Groq`, `VAPID`, serta `SMTP/Telegram` bila menguji notifikasi), lalu jalankan:

```bash
npm install
npm run dev
# Aplikasi berjalan di http://localhost:3000
```

### 4. Upload Firmware Perangkat *(Opsional)*

1. Buka `hardware/perangkat/perangkat.ino` di Arduino IDE.
2. Isi `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_URL`, dan `DEVICE_ID` sesuai perangkat yang didaftarkan di `/admin`.
3. Pilih board **`NodeMCU 1.0 (ESP-12E Module)`** dan unggah ke perangkat.

---

## Tech Stack

| Lapisan | Teknologi |
|---|---|
| **Frontend & API** | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| **Visualisasi** | ECharts, Leaflet |
| **Database & Realtime** | Supabase (PostgreSQL, Auth, RLS, Realtime) |
| **AI & Logika** | Google Gemini API, Groq API, Fuzzy Logic Mamdani |
| **Hardware** | NodeMCU V3 ESP8266, ADS1115, Sharp GP2Y1010AU0F, MQ-7 |

---

## File Penting

| File | Fungsi |
|---|---|
| `hardware/perangkat/perangkat.ino` | Program pembacaan sensor, kalibrasi baseline, dan pengiriman JSON |
| `lib/fuzzy/mamdani.ts` | Mesin inferensi *Fuzzy Logic Mamdani* dan defuzzifikasi *Centroid* |
| `services/sensor.ts` | Pemrosesan data sensor masuk, rata-rata 24 jam, dan pemicu notifikasi |
| `services/ai.ts` | Alur rekomendasi cache → Gemini → Groq → cadangan Permen LHK |
| `app/api/sensor-data/route.ts` | Endpoint penerima data telemetri dari mikrokontroler |
