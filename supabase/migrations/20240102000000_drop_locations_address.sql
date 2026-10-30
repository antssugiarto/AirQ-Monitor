-- Hapus kolom address dari tabel locations
-- Kolom ini tidak lagi digunakan dalam sistem

ALTER TABLE locations DROP COLUMN IF EXISTS address;
