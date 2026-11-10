# AirQ Monitor

Sistem Pemantauan Kualitas Udara Berbasis IoT dan Logika Fuzzy Mamdani (Terkalibrasi Permen LHK No. 14 Tahun 2020).

## Fitur Utama

- **Pemantauan Waktu Nyata**: Pembacaan sensor PM2.5 dan CO dari mikrokontroler IoT secara langsung via WebSocket realtime.
- **Inferensi Fuzzy Mamdani Murni**: Evaluasi mutu udara menggunakan fungsi keanggotaan trapesium dan segitiga dengan metode defuzzifikasi *Centroid* (Center of Area).
- **Mode Waktu Nyata & Regulasi 24 Jam**: Visualisasi fleksibel untuk pemantauan instan maupun kepatuhan regulasi lingkungan hidup.
- **Peta Interaktif**: Sebaran stasiun pemantau kualitas udara berbasis Leaflet.
- **Rekomendasi Perlindungan Adaptif**: Panduan mitigasi kesehatan terstruktur berbasis profil sasaran (Umum, Anak-Anak, Lansia, Ibu Hamil, dan Penderita Asma).
- **Notifikasi Multi-Saluran**: Web Push Notification, Email SMTP, dan Telegram Bot saat terjadi anomali atau udara memburuk.

## Teknologi

- **Frontend / Fullstack**: Next.js 16 (App Router & Turbopack), TypeScript, Tailwind CSS, ECharts.
- **Backend / Database**: Supabase (PostgreSQL, Realtime, Row Level Security, Auth).
- **Simulasi Fuzzy**: MATLAB Fuzzy Logic Toolbox (`buat_fuzzy.m` & `kualitas_udara.fis`).
- **Hardware Firmware**: ESP8266 C++ (`hardware/Final_3_P1/Final_3_P1.ino`).

## Menjalankan Proyek

1. **Instalasi Dependensi**:
   ```bash
   npm install
   ```

2. **Pengaturan Lingkungan**:
   Salin `.env.example` menjadi `.env.local` dan isi kredensial Supabase serta layanan notifikasi.

3. **Menjalankan Server Pengembangan**:
   ```bash
   npm run dev
   ```

4. **Kompilasi Produksi**:
   ```bash
   npm run build
   ```
