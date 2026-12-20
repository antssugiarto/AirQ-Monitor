<div align="center">

# AirQ Monitor

**IoT-Based Air Quality Monitoring and Mitigation Recommendation System**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![ESP8266](https://img.shields.io/badge/ESP8266-NodeMCU_V3-E7352C?logo=espressif&logoColor=white)](https://www.espressif.com)

</div>

---

## Overview

AirQ Monitor tracks fine particulate matter (**PM2.5**) and carbon monoxide (**CO**) in real time, then converts raw sensor readings into air quality scores and categories (**Fuzzy Logic Mamdani**) alongside actionable health protection guidance (**Generative AI**) aligned with Indonesia's **ISPU Permen LHK No. 14/2020** standard.

**Key Features:**
- **Dual-Mode Monitoring** — **Real-Time** mode (every 5 seconds) and **Regulatory** mode (24-hour moving average updated hourly).
- **Fuzzy Logic Mamdani** — Computes air quality score (`0–500`), ISPU category, and dominant pollutant using 25 inference rules and *Centroid* defuzzification.
- **AI Mitigation Recommendations** — Generates a concise summary, tailored advice for 5 user profiles (*General, Children, Elderly, Pregnant Women, Asthma*), and 4 protection protocols without altering server-computed values.
- **Tiered Cache & Fallback** — Combines `recommendation_cache`, automatic failover from Gemini to Groq, and official Permen LHK No. 14/2020 fallback guidance.
- **Public & Admin Dashboards** — Interactive location map, trend charts (`5s`–`1d`), Web Push, Email, and Telegram alerts, plus CSV data export.

---

## Project Architecture

```text
AirQ-Monitor/
├── hardware/
│   └── perangkat/perangkat.ino   → NodeMCU V3 ESP8266 firmware (ADS1115, Sharp GP2Y1010AU0F, MQ-7)
│
├── app/                          → Next.js 16 (App Router) — UI & API Routes
│   ├── (public)/                 → Public monitoring dashboard & mitigation details
│   ├── admin/                    → Admin panel (overview, locations, devices, profile)
│   ├── login/                    → Admin authentication & account management
│   └── api/                      → Telemetry ingestion, AI, chart history, push, & CSV export
│
├── components/                   → UI components (Leaflet map, ECharts, dashboard widgets)
├── services/                     → Core business logic (telemetry, Gemini/Groq AI, alerts, realtime)
├── repositories/                 → Direct Supabase database table access
├── lib/
│   ├── fuzzy/                    → Fuzzy Logic Mamdani engine (membership, rules, centroid)
│   ├── ispu/                     → Official ISPU Permen LHK No. 14/2020 formula (benchmark)
│   ├── constants/                → Regulatory guidelines & static fallback recommendations
│   ├── server/                   → Server-side initial data loaders (SSR)
│   └── supabase/                 → Supabase clients (admin, server, client)
│
├── supabase/
│   ├── migrations/               → SQL scripts for 8 tables, RLS policies, and Realtime
│   └── seed.sql                  → Initial seed data for locations and simulated devices
│
└── types/                        → Global TypeScript type definitions
```

---

## How It Works

```text
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Field Sensors   │ ──→ │  NodeMCU ESP8266 │ ──→ │  Next.js Server  │ ──→ │  Supabase DB     │
│  Sharp & MQ-7    │     │  POST JSON (5s)  │     │  Fuzzy Mamdani   │     │  Store & Cache   │
└──────────────────┘     └──────────────────┘     └──────────────────┘     └──────────────────┘
                                                           │
                          ┌────────────────────────────────┘
                          ▼
                   ┌──────────────────┐     ┌──────────────────┐
                   │  Generative AI   │ ──→ │  Web & Alerts    │
                   │  Gemini → Groq   │     │  Public & Admin  │
                   │  → ISPU Fallback │     │  Push/Email/Tele │
                   └──────────────────┘     └──────────────────┘
```

1. **Sensor Acquisition** — Sharp GP2Y1010AU0F (PM2.5) and MQ-7 (CO) are sampled via ADS1115 every 1 second after a 60-second baseline calibration, then sent as JSON to the server every 5 seconds.
2. **Fuzzy Evaluation** — The server computes the air quality score, category, and dominant pollutant using *Fuzzy Logic Mamdani* for both real-time and 24-hour regulatory cycles.
3. **AI Recommendation** — The server checks `recommendation_cache` first; on a cache miss, it calls Gemini (falling back to Groq on failure) under strict prompt constraints.
4. **Visualization & Alerts** — The public dashboard updates live, while the admin panel receives real-time notification logs and manages devices and locations.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) v20+ (compatible up to v24)
- Active [Supabase](https://supabase.com/) project
- API Keys for [Google Gemini](https://aistudio.google.com/) and [Groq](https://console.groq.com/)
- *(Optional for hardware upload)* Arduino IDE, CH340 driver, and `esp8266` board package

### 1. Clone the Repository

```bash
git clone https://github.com/antssugiarto/AirQ-Monitor.git
cd AirQ-Monitor
```

### 2. Set Up Supabase Database

Run the SQL files in `supabase/migrations/` sequentially (from `20240101000000` to `20241127000000`) inside the Supabase **SQL Editor**, then run `supabase/seed.sql` if you need initial sample data.

### 3. Configure Environment & Run Web App

Copy `.env.example` to `.env.local` and fill in your credentials (`Supabase`, `Gemini`, `Groq`, `VAPID`, and `SMTP/Telegram` if testing alerts), then run:

```bash
npm install
npm run dev
# App runs at http://localhost:3000
```

### 4. Upload Device Firmware *(Optional)*

1. Open `hardware/perangkat/perangkat.ino` in Arduino IDE.
2. Set `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_URL`, and `DEVICE_ID` to match the device registered in `/admin`.
3. Select the **`NodeMCU 1.0 (ESP-12E Module)`** board and upload to the device.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend & API** | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| **Visualization** | ECharts, Leaflet |
| **Database & Realtime** | Supabase (PostgreSQL, Auth, RLS, Realtime) |
| **AI & Logic** | Google Gemini API, Groq API, Fuzzy Logic Mamdani |
| **Hardware** | NodeMCU V3 ESP8266, ADS1115, Sharp GP2Y1010AU0F, MQ-7 |

---

## Key Files

| File | Purpose |
|---|---|
| `hardware/perangkat/perangkat.ino` | Sensor reading, baseline calibration, and JSON telemetry transmission |
| `lib/fuzzy/mamdani.ts` | *Fuzzy Logic Mamdani* inference engine and *Centroid* defuzzification |
| `services/sensor.ts` | Incoming telemetry processing, 24-hour average, and alert triggers |
| `services/ai.ts` | Recommendation pipeline: cache → Gemini → Groq → Permen LHK fallback |
| `app/api/sensor-data/route.ts` | API endpoint receiving telemetry payloads from the microcontroller |
