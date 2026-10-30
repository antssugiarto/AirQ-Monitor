INSERT INTO locations (id, name, latitude, longitude)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'Titik Pantura (Simulasi)',
  -6.9531,
  110.4496
) ON CONFLICT (id) DO NOTHING;

INSERT INTO devices (id, name, location_id, is_active)
VALUES (
  'ESP8266-SIM-01',
  'Sensor Utama Pantura',
  '11111111-1111-1111-1111-111111111111',
  true
) ON CONFLICT (id) DO NOTHING;
