# AirQ Monitor

Sistem Cerdas Berbasis Internet of Things (IoT) Menggunakan *Fuzzy Logic Mamdani* dan *Generative AI* untuk Pemantauan Kualitas Udara serta Rekomendasi Mitigasi Risiko, mengacu pada standar Indeks Standar Pencemar Udara (ISPU) Permen LHK No. 14 Tahun 2020.

## Ringkasan Sistem

AirQ Monitor memantau konsentrasi partikel debu halus (PM2.5) dan gas karbon monoksida (CO) secara waktu nyata menggunakan mikrokontroler NodeMCU V3 ESP8266. Data telemetri dikirim ke server Next.js setiap 5 detik, disimpan ke database PostgreSQL Supabase, dan dievaluasi menggunakan metode *Fuzzy Logic Mamdani* dalam dua mode (waktu nyata dan rata-rata bergerak 24 jam per jam). Hasil klasifikasi tersebut kemudian diterjemahkan oleh *Generative AI* (dengan pembatasan *Prompt Engineering* agar tidak mengubah skor maupun kategori) menjadi narasi rekomendasi mitigasi bagi lima profil pengguna beserta empat protokol perlindungan.

## Fitur Utama

- **Pemantauan Dua Mode (Waktu Nyata & Regulasi):** Menampilkan kondisi kualitas udara setiap 5 detik secara waktu nyata dan hasil evaluasi siklus regulasi per jam berbasis rata-rata bergerak 24 jam.
- **Inferensi *Fuzzy Logic Mamdani*:** Memadukan masukan PM2.5 dan CO dengan 5 himpunan keanggotaan (trapesium-segitiga), 25 aturan inferensi (*severity-max*), implikasi `MIN`, agregasi `MAX`, serta defuzzifikasi *Centroid* pada rentang skor `0–500`.
- **Rekomendasi Mitigasi *Generative AI*:** Menghasilkan narasi ringkas, rekomendasi tindakan untuk 5 profil (Umum, Anak-Anak, Lansia, Ibu Hamil, Asma), dan 4 protokol perlindungan dalam format JSON terstruktur.
- **Mekanisme Cache & Cadangan Berlapis:** Memanfaatkan tabel `recommendation_cache` (`result_id` untuk mode regulasi dan `cache_key` untuk mode waktu nyata), pengalihan otomatis dari Gemini ke Groq, serta rekomendasi cadangan resmi Permen LHK No. 14 Tahun 2020.
- **Panel Publik & Panel Administrasi:** Panel publik menyediakan skor ISPU, peta lokasi (Leaflet), grafik tren (ECharts), dan notifikasi Web Push; panel administrasi menyediakan pengelolaan lokasi, perangkat, status sensor, ekspor CSV, dan log notifikasi *real-time*.
- **Notifikasi Multi-Kanal:** Mengirim peringatan status perangkat maupun memburuknya kualitas udara melalui Email (SMTP), Bot Telegram, dan Web Push.

## Teknologi

- **Frontend & Backend:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, ECharts, Leaflet
- **Database & Realtime:** Supabase (PostgreSQL, Auth, Row Level Security, Realtime)
- **Generative AI:** Google Gemini API (utama) dan Groq API (cadangan)
- **Simulasi Fuzzy:** MATLAB Fuzzy Logic Toolbox (`buat_fuzzy.m`, `kualitas_udara.fis`)
- **Perangkat Keras & Firmware:** NodeMCU V3 ESP8266, ADS1115 16-bit ADC, Sharp GP2Y1010AU0F (PM2.5), MQ-7 4-pin (CO, indikatif), kipas blower 12V (`hardware/perangkat/perangkat.ino`)

## Struktur Direktori

```text
.
├── app/                   # Halaman publik, admin, login, dan API routes Next.js
├── components/            # Komponen UI (panel publik, admin, peta, grafik)
├── hardware/perangkat/    # Firmware NodeMCU V3 ESP8266 (perangkat.ino)
├── lib/
│   ├── constants/         # Pedoman Permen LHK No. 14/2020 & protokol cadangan
│   ├── fuzzy/             # Implementasi Fuzzy Logic Mamdani (membership, rules, centroid)
│   ├── ispu/              # Rumus ISPU resmi Permen LHK No. 14/2020 (pembanding)
│   ├── server/            # Pemuat data awal sisi server (SSR)
│   ├── supabase/          # Client Supabase (admin, server, client)
│   └── utils/             # Utilitas status perangkat, warna ISPU, dan jarak Haversine
├── public/                # Aset statis dan service worker Web Push (sw.js)
├── repositories/          # Lapisan akses tabel database Supabase
├── services/              # Logika bisnis (telemetri sensor, AI, notifikasi, push, realtime)
├── supabase/
│   ├── migrations/        # Skrip migrasi SQL (8 tabel, RLS, dan Realtime)
│   └── seed.sql           # Data awal lokasi dan perangkat simulasi
├── types/                 # Definisi tipe data TypeScript global
├── buat_fuzzy.m           # Skrip simulasi MATLAB Fuzzy Logic Toolbox
└── kualitas_udara.fis     # File model FIS hasil simulasi MATLAB
```

## Prasyarat

- **Node.js** versi 20 LTS atau lebih baru (termasuk v24) beserta `npm`
- Akun dan proyek **Supabase**
- API key **Google Gemini** dan **Groq**
- *(Opsional, untuk pemrograman perangkat keras)* **Arduino IDE**, driver USB-to-Serial (CH340/CH341), dan board package `esp8266` (`ESP8266 Community`)

## Cara Menjalankan Proyek

### 1. Instalasi Aplikasi Web

1. Klon repositori dan masuk ke folder proyek:
   ```bash
   git clone https://github.com/antssugiarto/AirQ-Monitor.git
   cd AirQ-Monitor
   ```
2. Pasang dependensi:
   ```bash
   npm install
   ```
3. Salin `.env.example` menjadi `.env.local`, lalu isi variabel lingkungan yang dibutuhkan:
   - **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - **Generative AI:** `GEMINI_API_KEY`, `GROQ_API_KEY`
   - **Web Push (VAPID):** `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
   - **Email & Telegram (opsional):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `TELEGRAM_BOT_TOKEN`
4. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
   Akses aplikasi melalui `http://localhost:3000`. Untuk build produksi, jalankan `npm run build` lalu `npm run start`.

### 2. Pengaturan Database Supabase

Jalankan seluruh file SQL di `supabase/migrations/` secara berurutan pada **SQL Editor** Supabase:
1. `20240101000000_initial_schema.sql`
2. `20240102000000_drop_locations_address.sql`
3. `20240103000000_notification_system.sql`
4. `20241024000000_realtime_recommendation_cache.sql`
5. `20241024000001_add_protocols_to_recommendation_cache.sql`
6. `20241127000000_merge_sensor_status.sql`

*(Opsional)* Jalankan `supabase/seed.sql` jika ingin mengisi data lokasi dan perangkat awal.

### 3. Pengaturan Firmware Perangkat Keras

1. Buka `hardware/perangkat/perangkat.ino` menggunakan Arduino IDE.
2. Sesuaikan nilai konfigurasi berikut:
   - `WIFI_SSID` dan `WIFI_PASSWORD` sesuai jaringan Wi-Fi lokal
   - `SERVER_URL` mengarah ke endpoint `/api/sensor-data` server Anda
   - `DEVICE_ID` sesuai ID perangkat yang didaftarkan di Panel Administrasi
3. Pilih board **`NodeMCU 1.0 (ESP-12E Module)`** lalu unggah kode ke perangkat. Seluruh pustaka yang digunakan (`Wire.h`, `ESP8266WiFi.h`, `ESP8266HTTPClient.h`, `WiFiClientSecure.h`) sudah termasuk bawaan paket board `esp8266`.

## Cara Penggunaan

- **Panel Publik (`/`):** Memantau skor dan kategori kualitas udara pada mode **Waktu Nyata** atau **Regulasi**, melihat konsentrasi PM2.5 dan CO, peta lokasi, grafik tren polutan (`5s` hingga `1d`), mengaktifkan notifikasi Web Push, serta membuka halaman **Lihat rekomendasi lengkap** untuk memilih panduan berdasarkan 5 profil pengguna.
- **Panel Administrasi (`/admin`):** Masuk melalui `/login` untuk memantau status perangkat (`Aktif`, `Nonaktif`, `Bermasalah`), mengelola titik lokasi dan perangkat, melihat log notifikasi *real-time*, mengatur profil admin dan ID chat Telegram, serta mengekspor riwayat pembacaan sensor ke CSV.
