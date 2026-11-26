-- Migration: Merge sensor_pm25_status + sensor_co_status -> sensor_status
-- Alasan: Logika bisnis sudah digabung jadi 1 status "Bermasalah".
--         Tidak perlu lagi membedakan sensor mana yang bermasalah di level DB.

-- 1. Tambah kolom baru sensor_status
ALTER TABLE devices
  ADD COLUMN IF NOT EXISTS sensor_status VARCHAR(20) DEFAULT NULL;

-- 2. Migrasi data lama secara aman jika kolom lama masih ada
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'devices'
      AND column_name = 'sensor_pm25_status'
  ) AND EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'devices'
      AND column_name = 'sensor_co_status'
  ) THEN
    UPDATE devices
    SET sensor_status = CASE
      WHEN sensor_pm25_status = 'Bermasalah' OR sensor_co_status = 'Bermasalah' THEN 'Bermasalah'
      WHEN sensor_pm25_status = 'Aktif' OR sensor_co_status = 'Aktif' THEN 'Aktif'
      ELSE NULL
    END;
  END IF;
END $$;

-- 3. Hapus kolom lama
ALTER TABLE devices
  DROP COLUMN IF EXISTS sensor_pm25_status,
  DROP COLUMN IF EXISTS sensor_co_status;
