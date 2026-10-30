-- Migrasi: Dukung caching rekomendasi AI untuk mode Waktu Nyata
-- Sebelumnya result_id wajib (NOT NULL) sehingga hanya mode Regulasi yang bisa disimpan.
-- Setelah migrasi ini, mode Waktu Nyata juga dapat disimpan menggunakan cache_key.

-- 1. Jadikan result_id opsional (nullable) agar entri Waktu Nyata tidak perlu result_id
ALTER TABLE recommendation_cache
  ALTER COLUMN result_id DROP NOT NULL;

-- 2. Tambah kolom cache_key sebagai identifikasi kondisi Waktu Nyata
--    Format: rt_{device_id}_{status}_{score_bucket}
--    Contoh: rt_DEV01ABCDE_Sedang_60
ALTER TABLE recommendation_cache
  ADD COLUMN IF NOT EXISTS cache_key TEXT;

-- 3. Index untuk pencarian cepat berdasarkan cache_key
CREATE INDEX IF NOT EXISTS idx_recommendation_cache_key
  ON recommendation_cache (cache_key)
  WHERE cache_key IS NOT NULL;
