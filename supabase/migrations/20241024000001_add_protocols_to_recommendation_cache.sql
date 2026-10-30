-- Migrasi: Tambah kolom protocols untuk menyimpan narasi protokol perlindungan AI
-- Satu kesatuan dengan ai_narrative (ringkasan) dan recommendations (rekomendasi per profil)
ALTER TABLE recommendation_cache
  ADD COLUMN IF NOT EXISTS protocols JSONB;
