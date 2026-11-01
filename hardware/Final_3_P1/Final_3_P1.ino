#include <Wire.h>
#include <math.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>

const char* WIFI_SSID     = "Sianindo";
const char* WIFI_PASSWORD = "laliikaku";
const char* SERVER_URL    = "https://airqmonitor-id.vercel.app/api/sensor-data";

const char* DEVICE_ID = "SYBEQXA6UD";

const uint8_t PM_LED_PIN     = D5;
const uint8_t GREEN_LED_PIN  = D6;
const uint8_t YELLOW_LED_PIN = D7;

const uint8_t  ADS_ADDR       = 0x48;
const uint16_t ADS_MQ7_CONFIG = 0xC3E3;
const uint16_t ADS_GP_CONFIG  = 0xD3E3;
const float    ADS_LSB_V      = 0.000125f;

const float PM_SENSITIVITY        = 0.18f;   // Dikalibrasi agar responsif: delta 0.8V - 1.0V asap mencapai 500+ ug/m3
const float PM_BASELINE_UG_M3     = 25.0f;
const float PM_MAX_UG_M3          = 2000.0f; // Sesuai batas atas sistem (SENSOR_PM25_MAX_THRESHOLD = 2000)
const float PM_MIN_VALID_VOLTAGE  = 0.40f;   // Batas bawah deteksi cabut (cabut = 0.2V, udara bersih = 0.6V - 0.7V)
const float PM_MAX_VALID_VOLTAGE  = 3.80f;   // Batas atas diperluas agar asap pekat tidak dianggap error

const float MQ7_VC                = 5.0f;
const float MQ7_RL_OHM            = 2000.0f;
const float MQ7_R0_OHM            = 1454.4f;
const float CO_CURVE_A            = 100.0f;
const float CO_CURVE_B            = -1.5f;
const float CO_UG_M3_PER_PPM      = 1145.0f;
const float MQ7_MIN_VALID_VOLTAGE = 0.45f;
const float MQ7_MAX_VALID_VOLTAGE = 4.50f;   // Diperluas ke 4.50V (karena sensor 5V saat asap tebal bisa 3.5V-4.0V)

const float CO_DISPLAY_BASELINE_PPM = 0.48f;
const float CO_RESPONSE_EXPONENT    = 30.0f; // Eksponen penuh agar sensitif mendeteksi asap CO hingga 45k+
const float CO_MAX_UG_M3            = 2000000.0f; // Batas atas CO 2.000.000 ug/m3 (2 juta ug/m3)

const unsigned long WARMUP_TIME_MS        = 30000UL;
const unsigned long SAMPLE_INTERVAL_MS    = 1000UL;
const unsigned long SEND_INTERVAL_MS      = 5000UL;
const unsigned long RECOVERY_STABILIZE_MS = 10000UL; // 10 detik jeda pemanasan ulang saat sensor dicolok kembali
const int           BASELINE_SAMPLES      = 30;

float pmBaselineVoltage = 0.0f;
float coBaselineVoltage = NAN;

float pmValueUGM3 = 0.0f;
float coValuePPM  = 0.0f;
float coValueUGM3 = 0.0f;

unsigned long recoveryStartTime = 0;
bool isStabilizing = false;

unsigned long lastSendTime = 0;

float readADSVoltage(uint16_t config) {
  Wire.beginTransmission(ADS_ADDR);
  Wire.write(0x01);
  Wire.write((uint8_t)(config >> 8));
  Wire.write((uint8_t)(config & 0xFF));

  if (Wire.endTransmission() != 0) return NAN;

  delay(3);

  Wire.beginTransmission(ADS_ADDR);
  Wire.write(0x00);

  if (Wire.endTransmission() != 0) return NAN;
  if (Wire.requestFrom(ADS_ADDR, (uint8_t)2) != 2) return NAN;

  uint16_t rawBits = ((uint16_t)Wire.read() << 8) | (uint16_t)Wire.read();
  return (float)((int16_t)rawBits) * ADS_LSB_V;
}

float readPMVoltage() {
  digitalWrite(PM_LED_PIN, LOW);
  delayMicroseconds(280);

  float voltage = readADSVoltage(ADS_GP_CONFIG);

  delayMicroseconds(40);
  digitalWrite(PM_LED_PIN, HIGH);
  delayMicroseconds(9680);

  return voltage;
}

void calibrateBaseline() {
  float sumPM = 0.0f;
  float sumCO = 0.0f;
  int countPM = 0;
  int countCO = 0;

  Serial.println();
  Serial.println("Pemanasan sensor:");

  for (int s = WARMUP_TIME_MS / 1000; s > 0; s--) {
    Serial.print("Pemanasan: ");
    Serial.print(s);
    Serial.println(" detik");
    delay(1000);
  }

  Serial.println();
  Serial.println("Mengambil baseline...");

  for (int i = 0; i < BASELINE_SAMPLES; i++) {
    float pmVoltage = readPMVoltage();
    float mqVoltage = readADSVoltage(ADS_MQ7_CONFIG);

    if (isfinite(pmVoltage) && pmVoltage >= PM_MIN_VALID_VOLTAGE && pmVoltage <= PM_MAX_VALID_VOLTAGE) {
      sumPM += pmVoltage;
      countPM++;
    }

    if (isfinite(mqVoltage) && mqVoltage >= MQ7_MIN_VALID_VOLTAGE && mqVoltage <= MQ7_MAX_VALID_VOLTAGE) {
      sumCO += mqVoltage;
      countCO++;
    }

    Serial.print("Baseline ");
    Serial.print(i + 1);
    Serial.print("/");
    Serial.println(String(BASELINE_SAMPLES));
    delay(1000);
  }

  pmBaselineVoltage = (countPM > 0) ? (sumPM / countPM) : 0.65f;
  coBaselineVoltage = (countCO > 0) ? (sumCO / countCO) : 0.80f;

  // Pengamanan batas baseline: pastikan baseline hanya mengambil rentang udara bersih
  // Mencegah baseline terkontaminasi asap jika alat dinyalakan saat ada asap di sekitar
  if (pmBaselineVoltage > 0.80f) pmBaselineVoltage = 0.80f;
  if (pmBaselineVoltage < 0.45f) pmBaselineVoltage = 0.60f;

  if (isfinite(coBaselineVoltage)) {
    if (coBaselineVoltage > 1.10f) coBaselineVoltage = 1.10f;
    if (coBaselineVoltage < 0.50f) coBaselineVoltage = 0.80f;
  }

  Serial.println();
  Serial.println("--- Baseline ---");
  Serial.print("PM baseline voltage: ");
  Serial.print(pmBaselineVoltage, 4);
  Serial.println(" V");

  Serial.print("MQ-7 baseline voltage: ");
  if (isfinite(coBaselineVoltage)) {
    Serial.print(coBaselineVoltage, 4);
    Serial.println(" V");
  } else {
    Serial.println("GAGAL");
  }

  Serial.print("MQ-7 R0: ");
  Serial.print(MQ7_R0_OHM, 1);
  Serial.println(" ohm");

  if (countPM == 0 || countCO == 0) {
    Serial.println("PERINGATAN: Baseline salah satu sensor gagal.");
  }

  // Langsung set LED hijau jika kedua baseline berhasil
  if (countPM > 0 && countCO > 0) {
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(YELLOW_LED_PIN, LOW);
    Serial.println("Status: NORMAL (LED HIJAU)");
  } else {
    Serial.println("Status: BERMASALAH (LED KUNING)");
  }

  Serial.println("Sistem mulai.");
  Serial.println();
}

void updatePM(float pmVoltage) {
  if (pmBaselineVoltage <= 0.001f) {
    pmValueUGM3 = PM_BASELINE_UG_M3;
    return;
  }

  if (pmVoltage >= pmBaselineVoltage) {
    // Tegangan di atas baseline (ada partikel debu): hitung pertambahan konsentrasi
    pmValueUGM3 = PM_BASELINE_UG_M3 + ((pmVoltage - pmBaselineVoltage) * (100.0f / PM_SENSITIVITY));
  } else {
    // Tegangan sedikit di bawah baseline (udara bersih):
    // Skalakan proporsional terhadap baseline, jangan biarkan amblas ke 0
    float ratio = pmVoltage / pmBaselineVoltage;
    pmValueUGM3 = PM_BASELINE_UG_M3 * ratio;
    if (pmValueUGM3 < 5.0f) pmValueUGM3 = 5.0f; // Batas bawah natural debu di udara
  }

  if (pmValueUGM3 > PM_MAX_UG_M3) pmValueUGM3 = PM_MAX_UG_M3;
}

float calculateRawCO(float voltage) {
  if (!isfinite(voltage) || voltage <= 0.001f || voltage >= MQ7_VC) return NAN;

  const float rs = MQ7_RL_OHM * ((MQ7_VC / voltage) - 1.0f);
  const float ratio = rs / MQ7_R0_OHM;

  if (!isfinite(ratio) || ratio <= 0.0f) return NAN;
  return CO_CURVE_A * powf(ratio, CO_CURVE_B);
}

void updateCO(float mqVoltage) {
  const float rawCO = calculateRawCO(mqVoltage);
  const float rawBaselineCO = calculateRawCO(coBaselineVoltage);

  if (!isfinite(rawCO) || !isfinite(rawBaselineCO) || rawBaselineCO <= 0.0f) {
    coValuePPM  = NAN;
    coValueUGM3 = NAN;
    return;
  }

  const float ratio = rawCO / rawBaselineCO;
  if (ratio <= 0.0f) {
    coValuePPM  = NAN;
    coValueUGM3 = NAN;
    return;
  }

  if (ratio <= 1.0f) {
    // Udara bersih di sekitar baseline:
    // Skalakan linier terhadap baseline, JANGAN gunakan pangkat 30 agar tidak amblas ke 0
    coValuePPM = CO_DISPLAY_BASELINE_PPM * ratio;
    if (coValuePPM < 0.20f) coValuePPM = 0.20f; // Batas bawah natural background CO
  } else {
    // Ada polusi CO di atas baseline (ratio > 1.0):
    // Gunakan eksponen penuh (30.0) agar sensitif mendeteksi asap/CO pembakaran hingga 45k+
    float calcPPM = CO_DISPLAY_BASELINE_PPM * powf(ratio, CO_RESPONSE_EXPONENT);
    if (calcPPM > (CO_MAX_UG_M3 / CO_UG_M3_PER_PPM)) {
      calcPPM = CO_MAX_UG_M3 / CO_UG_M3_PER_PPM;
    }
    coValuePPM = calcPPM;
  }

  coValueUGM3 = coValuePPM * CO_UG_M3_PER_PPM;
  if (coValueUGM3 > CO_MAX_UG_M3) {
    coValueUGM3 = CO_MAX_UG_M3;
  }
}

void updateLEDs(bool pmOK, bool mqOK) {
  // LED langsung responsif: hijau jika kedua sensor valid, kuning jika salah satu bermasalah
  if (pmOK && mqOK) {
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(YELLOW_LED_PIN, LOW);
  } else {
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(YELLOW_LED_PIN, HIGH);
  }
}

void printReadings(float pmVoltage, float mqVoltage, bool pmOK, bool mqOK, bool isStab, int remSec) {
  Serial.println("------------------------------");
  if (isStab) {
    Serial.print("Status: STABILISASI HEATER (");
    Serial.print(remSec);
    Serial.println(" detik tersisa)");
  }

  Serial.print("PM voltage: ");
  if (isfinite(pmVoltage)) {
    Serial.print(pmVoltage, 4);
    Serial.print(" V | ");
    Serial.println(pmOK ? "VALID" : "INVALID");
  } else {
    Serial.println("GAGAL DIBACA");
  }

  Serial.print("PM: ");
  if (isfinite(pmValueUGM3)) {
    Serial.print(pmValueUGM3, 2);
    Serial.println(" ug/m3");
  } else if (isStab) {
    Serial.println("NaN (menstabilkan sensor...)");
  } else {
    Serial.println("NaN (sensor bermasalah)");
  }

  Serial.print("MQ-7 voltage: ");
  if (isfinite(mqVoltage)) {
    Serial.print(mqVoltage, 4);
    Serial.print(" V | ");
    Serial.println(mqOK ? "VALID" : "INVALID");
  } else {
    Serial.println("GAGAL DIBACA");
  }

  Serial.print("CO: ");
  if (isfinite(coValuePPM) && isfinite(coValueUGM3)) {
    Serial.print(coValuePPM, 2);
    Serial.print(" ppm / ");
    Serial.print(coValueUGM3, 2);
    Serial.println(" ug/m3");
  } else if (isStab) {
    Serial.println("NaN (menstabilkan heater...)");
  } else {
    Serial.println("NaN (sensor bermasalah)");
  }

  Serial.print("LED: ");
  Serial.println(digitalRead(GREEN_LED_PIN) == HIGH ? "HIJAU" : "KUNING");
  Serial.println();
}

void connectWiFi() {
  Serial.print("Menghubungkan ke WiFi: ");
  Serial.println(WIFI_SSID);

  WiFi.persistent(false);
  WiFi.disconnect(true);
  delay(100);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    delay(500);
    Serial.print(".");
    yield();
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println();
    Serial.print("WiFi terhubung! IP: ");
    Serial.println(WiFi.localIP().toString());
  } else {
    Serial.println();
    Serial.println("WiFi belum terhubung, mencoba ulang di latar belakang.");
  }
  Serial.println();
}

void sendDataToServer() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[Kirim] WiFi belum terhubung, melewati pengiriman.");
    return;
  }

  // Kirim 0 jika sensor tidak valid agar server dapat mendeteksi status Bermasalah
  float sendPm25 = isfinite(pmValueUGM3) ? pmValueUGM3 : 0.0f;
  float sendCo   = isfinite(coValueUGM3) ? coValueUGM3 : 0.0f;

  yield();
  ESP.wdtFeed();

  WiFiClientSecure* secureClient = new WiFiClientSecure();
  if (!secureClient) {
    Serial.println("[Kirim] Gagal alokasi memori secureClient.");
    return;
  }

  // Konfigurasi BearSSL untuk HTTPS Vercel
  secureClient->setInsecure();
  secureClient->setBufferSizes(4096, 512); // Buffer RX 4KB cukup untuk certificate chain Vercel (~3.2KB), TX 512B
  secureClient->setTimeout(3000);

  HTTPClient http;
  http.setTimeout(3000);
  http.setReuse(false);

  if (!http.begin(*secureClient, SERVER_URL)) {
    Serial.println("[Kirim] Gagal memulai koneksi HTTP.");
    delete secureClient;
    return;
  }

  http.addHeader("Content-Type", "application/json");

  String payload = "{";
  payload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"pm25\":"        + String(sendPm25, 2) + ",";
  payload += "\"co\":"          + String(sendCo, 2);
  payload += "}";

  yield();
  int httpCode = http.POST(payload);
  yield();
  ESP.wdtFeed();

  Serial.print("[Kirim] Status: ");
  Serial.print(httpCode);

  if (httpCode > 0) {
    Serial.print(" | Response: ");
    Serial.println(http.getString());
  } else {
    Serial.println(" | Error: " + http.errorToString(httpCode));
  }

  http.end();
  secureClient->stop();
  delete secureClient;
}

void setup() {
  Serial.begin(115200);

  // 1. Setup pin sensor & indikator LANGSUNG di awal
  // Begitu dicolok ke power, LED KUNING LANGSUNG MENYALA SEKETIKA
  pinMode(PM_LED_PIN,     OUTPUT);
  pinMode(GREEN_LED_PIN,  OUTPUT);
  pinMode(YELLOW_LED_PIN, OUTPUT);

  digitalWrite(PM_LED_PIN,     HIGH);
  digitalWrite(GREEN_LED_PIN,  LOW);
  digitalWrite(YELLOW_LED_PIN, HIGH); // LED KUNING LANGSUNG MENYALA!

  Wire.begin(D2, D1);
  Wire.setClock(100000);

  delay(100);

  // 2. Hubungkan WiFi (LED kuning tetap menyala tanda sistem sedang bersiap)
  connectWiFi();

  // 3. Kalibrasi sensor & pemanasan
  calibrateBaseline();

  recoveryStartTime = millis() - RECOVERY_STABILIZE_MS; // Langsung siap setelah baseline awal
  lastSendTime = millis();
}

void loop() {
  unsigned long startTime = millis();

  float pmVoltage = readPMVoltage();
  float mqVoltage = readADSVoltage(ADS_MQ7_CONFIG);

  bool pmOK = isfinite(pmVoltage) && pmVoltage >= PM_MIN_VALID_VOLTAGE && pmVoltage <= PM_MAX_VALID_VOLTAGE;
  bool mqOK = isfinite(mqVoltage) && mqVoltage >= MQ7_MIN_VALID_VOLTAGE && mqVoltage <= MQ7_MAX_VALID_VOLTAGE && isfinite(coBaselineVoltage);
  bool rawSensorsOK = pmOK && mqOK;

  int remSec = 0;

  if (!rawSensorsOK) {
    // Sensor dicabut / bermasalah: reset timer stabilisasi, nilai langsung NaN, LED kuning
    recoveryStartTime = 0;
    isStabilizing = false;
    pmValueUGM3 = NAN;
    coValuePPM  = NAN;
    coValueUGM3 = NAN;
    updateLEDs(false, false);
  } else {
    // Kedua sensor terbaca valid voltasenya
    if (recoveryStartTime == 0) {
      // Sensor baru saja dicolok kembali! Mulai hitung mundur stabilisasi
      recoveryStartTime = millis();
    }

    unsigned long elapsed = millis() - recoveryStartTime;
    if (elapsed < RECOVERY_STABILIZE_MS) {
      // Masih dalam masa jeda stabilisasi (heater MQ-7 sedang dipanaskan kembali)
      isStabilizing = true;
      remSec = (int)((RECOVERY_STABILIZE_MS - elapsed + 999) / 1000);
      pmValueUGM3 = NAN;
      coValuePPM  = NAN;
      coValueUGM3 = NAN;
      updateLEDs(false, false); // LED kuning selama stabilisasi
    } else {
      // Sensor sudah stabil sempurna!
      isStabilizing = false;
      updatePM(pmVoltage);
      updateCO(mqVoltage);
      updateLEDs(true, true); // LED hijau
    }
  }

  printReadings(pmVoltage, mqVoltage, pmOK, mqOK, isStabilizing, remSec);

  if (millis() - lastSendTime >= SEND_INTERVAL_MS) {
    sendDataToServer();
    lastSendTime = millis();
  }

  while (millis() - startTime < SAMPLE_INTERVAL_MS) {
    delay(1);
  }
}
