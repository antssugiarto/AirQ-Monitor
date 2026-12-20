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

AirQ Monitor tracks fine particulate matter (PM2.5) and carbon monoxide (CO) in real time, converts raw sensor readings into air quality scores and categories using Fuzzy Logic Mamdani, and generates health mitigation guidance using Generative AI based on Indonesia's ISPU Permen LHK No. 14/2020 standard.

What it includes:
- Real-time monitoring every 5 seconds and hourly regulatory monitoring using a 24-hour moving average.
- Fuzzy Logic Mamdani scoring (`0–500`), ISPU categorization, and dominant pollutant detection across 25 inference rules with Centroid defuzzification.
- Health recommendations for five user profiles (General, Children, Elderly, Pregnant Women, Asthma) and four protection protocols, constrained to match server-computed status.
- Tiered recommendation handling via `recommendation_cache`, automatic failover from Gemini to Groq, and static Permen LHK No. 14/2020 fallback guidance.
- Public dashboard (location map, trend charts from `5s` to `1d`, Web Push alerts) and admin panel (device/location management, Email & Telegram notifications, CSV export).

---

## Project Architecture

```text
AirQ-Monitor/
├── hardware/
│   └── perangkat/perangkat.ino   # NodeMCU V3 ESP8266 firmware (ADS1115, Sharp GP2Y1010AU0F, MQ-7)
├── app/                          # Next.js 16 (App Router) UI & API routes
│   ├── (public)/                 # Public monitoring dashboard & mitigation details
│   ├── admin/                    # Admin panel (overview, locations, devices, profile)
│   ├── login/                    # Admin authentication & account management
│   └── api/                      # Telemetry ingestion, AI, chart history, push, & CSV export
├── components/                   # UI components (Leaflet map, ECharts, dashboard widgets)
├── services/                     # Core business logic (telemetry, Gemini/Groq AI, alerts, realtime)
├── repositories/                 # Direct Supabase database table access
├── lib/
│   ├── fuzzy/                    # Fuzzy Logic Mamdani engine (membership, rules, centroid)
│   ├── ispu/                     # Official ISPU Permen LHK No. 14/2020 formula (benchmark)
│   ├── constants/                # Regulatory guidelines & static fallback recommendations
│   ├── server/                   # Server-side initial data loaders (SSR)
│   └── supabase/                 # Supabase clients (admin, server, client)
├── supabase/
│   ├── migrations/               # SQL scripts for 8 tables, RLS policies, and Realtime
│   └── seed.sql                  # Initial seed data for locations and simulated devices
└── types/                        # Global TypeScript type definitions
```

---

## How It Works

```text
Field Sensors (Sharp & MQ-7)
  -> NodeMCU ESP8266 (POST JSON every 5s)
  -> Next.js Server (Fuzzy Logic Mamdani)
  -> Supabase DB (Store readings & cache)
  -> Generative AI (Gemini -> Groq -> ISPU Fallback)
  -> Web & Alerts (Public dashboard, Admin panel, Push / Email / Telegram)
```

1. Sharp GP2Y1010AU0F (PM2.5) and MQ-7 (CO) are sampled via ADS1115 every second after a 60-second baseline calibration, then sent as JSON to the server every 5 seconds.
2. The server evaluates both real-time readings and 24-hour moving averages using Fuzzy Logic Mamdani to determine the score, category, and dominant pollutant.
3. For mitigation guidance, the server checks `recommendation_cache` first and only calls Gemini (or Groq on failure) when no cached entry matches.
4. The public dashboard updates live, while the admin panel tracks notification logs and manages devices and locations.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) v20+ (compatible up to v24)
- Active [Supabase](https://supabase.com/) project
- API keys for [Google Gemini](https://aistudio.google.com/) and [Groq](https://console.groq.com/)
- Arduino IDE, CH340 driver, and `esp8266` board package *(only needed if flashing hardware)*

### 1. Clone the Repository

```bash
git clone https://github.com/antssugiarto/AirQ-Monitor.git
cd AirQ-Monitor
```

### 2. Set Up Supabase Database

Run the SQL files in `supabase/migrations/` sequentially (from `20240101000000` to `20241127000000`) inside the Supabase SQL Editor, then run `supabase/seed.sql` if you need initial sample data.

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
3. Select the `NodeMCU 1.0 (ESP-12E Module)` board and upload to the device.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend & API | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| Visualization | ECharts, Leaflet |
| Database & Realtime | Supabase (PostgreSQL, Auth, RLS, Realtime) |
| AI & Logic | Google Gemini API, Groq API, Fuzzy Logic Mamdani |
| Hardware | NodeMCU V3 ESP8266, ADS1115, Sharp GP2Y1010AU0F, MQ-7 |

---

## Key Files

| File | Purpose |
|---|---|
| `hardware/perangkat/perangkat.ino` | Sensor reading, baseline calibration, and JSON telemetry transmission |
| `lib/fuzzy/mamdani.ts` | Fuzzy Logic Mamdani inference engine and Centroid defuzzification |
| `services/sensor.ts` | Incoming telemetry processing, 24-hour average, and alert triggers |
| `services/ai.ts` | Recommendation pipeline (cache, Gemini, Groq, and Permen LHK fallback) |
| `app/api/sensor-data/route.ts` | API endpoint receiving telemetry payloads from the microcontroller |
