-- ============================================================
-- Migration: Sistem Notifikasi
-- Jalankan di Supabase SQL Editor
-- ============================================================

-- 1. Tambah kolom telegram_chat_id ke tabel users
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;

-- 2. Tambah kolom sensor status ke tabel devices
ALTER TABLE devices ADD COLUMN IF NOT EXISTS sensor_pm25_status VARCHAR(20) DEFAULT 'Aktif';
ALTER TABLE devices ADD COLUMN IF NOT EXISTS sensor_co_status  VARCHAR(20) DEFAULT 'Aktif';

-- 3. Redesain tabel notification_logs
ALTER TABLE notification_logs DROP COLUMN IF EXISTS result_id;
ALTER TABLE notification_logs DROP COLUMN IF EXISTS recipient_email;
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS channel VARCHAR(20) NOT NULL DEFAULT 'email';
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS message TEXT NOT NULL DEFAULT '';
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS air_quality_result_id UUID REFERENCES air_quality_results(id) ON DELETE SET NULL;
ALTER TABLE notification_logs ALTER COLUMN device_id DROP NOT NULL;
ALTER TABLE notification_logs ALTER COLUMN status_triggered DROP NOT NULL;

-- 4. Tabel baru: push_subscriptions (Web Push publik)
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id        UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    endpoint  TEXT    NOT NULL UNIQUE,
    p256dh    TEXT    NOT NULL,
    auth      TEXT    NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- RLS push_subscriptions: publik bisa mendaftar (insert), authenticated/admin bisa baca
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can subscribe" ON push_subscriptions FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow authenticated read for push_subscriptions" ON push_subscriptions FOR SELECT USING (auth.role() = 'authenticated');

-- 5. Realtime publikasi untuk notification_logs
-- Pastikan tabel notification_logs ada dalam publikasi realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
    AND schemaname = 'public' 
    AND tablename = 'notification_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE notification_logs;
  END IF;
END $$;
