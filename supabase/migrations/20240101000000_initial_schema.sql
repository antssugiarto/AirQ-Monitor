-- Skema Database Sistem Kualitas Udara Berbasis IoT

-- Mengaktifkan ekstensi uuid-ossp jika belum ada
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabel Locations
CREATE TABLE locations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    address TEXT,
    latitude FLOAT,
    longitude FLOAT,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 2. Tabel Devices
CREATE TABLE devices (
    id VARCHAR(50) PRIMARY KEY, -- ID dari ESP8266 (mis. MAC Address)
    name VARCHAR(255) NOT NULL,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true NOT NULL,
    last_seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 3. Tabel Users
CREATE TABLE users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 4. Tabel Sensor Readings
CREATE TABLE sensor_readings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id VARCHAR(50) NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    pm25 FLOAT NOT NULL,
    co FLOAT NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 5. Tabel Air Quality Results (Hasil Fuzzy Logic)
CREATE TABLE air_quality_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reading_id UUID NOT NULL REFERENCES sensor_readings(id) ON DELETE CASCADE,
    device_id VARCHAR(50) NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    fuzzy_score FLOAT NOT NULL,
    status VARCHAR(50) NOT NULL,
    dominant_pollutant VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 6. Tabel Recommendation Cache
CREATE TABLE recommendation_cache (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    result_id UUID NOT NULL REFERENCES air_quality_results(id) ON DELETE CASCADE,
    ai_narrative TEXT,
    recommendations JSONB,
    health_risk_level VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 7. Tabel Notification Logs
CREATE TABLE notification_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id VARCHAR(50) NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    result_id UUID NOT NULL REFERENCES air_quality_results(id) ON DELETE CASCADE,
    recipient_email VARCHAR(255) NOT NULL,
    status_triggered VARCHAR(50) NOT NULL,
    is_success BOOLEAN DEFAULT false NOT NULL,
    sent_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Setup Row Level Security (RLS)
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE air_quality_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE recommendation_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;

-- Kebijakan akses Publik (Dashboard Publik hanya butuh read-only untuk data sensor)
CREATE POLICY "Allow public read access for locations" ON locations FOR SELECT USING (true);
CREATE POLICY "Allow public read access for devices" ON devices FOR SELECT USING (true);
CREATE POLICY "Allow public read access for sensor_readings" ON sensor_readings FOR SELECT USING (true);
CREATE POLICY "Allow public read access for air_quality_results" ON air_quality_results FOR SELECT USING (true);
CREATE POLICY "Allow public read access for recommendation_cache" ON recommendation_cache FOR SELECT USING (true);

-- Kebijakan akses Authenticated (Admin Dashboard)
-- Catatan: Backend Next.js menggunakan Service Role Key untuk operasi write/insert (bypass RLS)
CREATE POLICY "Allow admin all operations on locations" ON locations FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow admin all operations on devices" ON devices FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow admin all operations on users" ON users FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow admin all operations on notification_logs" ON notification_logs FOR ALL USING (auth.role() = 'authenticated');
