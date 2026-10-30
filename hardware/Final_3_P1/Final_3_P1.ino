#include <Wire.h>
#include <math.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>

const char* WIFI_SSID     = "Sianindo";
const char* WIFI_PASSWORD = "laliikaku";
const char* SERVER_URL    = "https://airqmonitor-id.vercel.app/api/sensor-data";

const char* DEVICE_ID = "10547TNLXR";

const uint8_t PM_LED_PIN     = D5;
const uint8_t GREEN_LED_PIN  = D6;
const uint8_t YELLOW_LED_PIN = D7;

const uint8_t  ADS_ADDR       = 0x48;
const uint16_t ADS_MQ7_CONFIG = 0xC3E3;
const uint16_t ADS_GP_CONFIG  = 0xD3E3;
const float    ADS_LSB_V      = 0.000125f;

const float PM_SENSITIVITY    = 0.5f;
const float PM_BASELINE_UG_M3 = 25.0f;

const float MQ7_VC           = 5.0f;
const float MQ7_RL_OHM       = 2000.0f;
const float MQ7_R0_OHM       = 1454.4f;
const float CO_CURVE_A       = 100.0f;
const float CO_CURVE_B       = -1.5f;
const float CO_UG_M3_PER_PPM = 1145.0f;

const float CO_DISPLAY_BASELINE_PPM = 0.48f;
const float CO_RESPONSE_EXPONENT    = 30.0f;

const unsigned long WARMUP_TIME_MS     = 60000UL;
const unsigned long SAMPLE_INTERVAL_MS = 1000UL;
const unsigned long SEND_INTERVAL_MS   = 5000UL;
const int           BASELINE_SAMPLES   = 30;

float pmBaselineVoltage = 0.0f;
float coBaselineVoltage = NAN;

float pmValueUGM3 = 0.0f;
float coValuePPM  = 0.0f;
float coValueUGM3 = 0.0f;

int validCount   = 0;
int invalidCount = 0;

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

    if (isfinite(pmVoltage) && pmVoltage >= 0.80f && pmVoltage <= 3.30f) {
      sumPM += pmVoltage;
      countPM++;
    }

    if (isfinite(mqVoltage) && mqVoltage >= 0.45f && mqVoltage <= 3.30f) {
      sumCO += mqVoltage;
      countCO++;
    }

    Serial.print("Baseline ");
    Serial.print(i + 1);
    Serial.print("/");
    Serial.println(BASELINE_SAMPLES);
    delay(1000);
  }

  pmBaselineVoltage = (countPM > 0) ? (sumPM / countPM) : 0.0f;
  coBaselineVoltage = (countCO > 0) ? (sumCO / countCO) : NAN;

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

  Serial.println("Sistem mulai.");
  Serial.println();
}

void updatePM(float pmVoltage) {
  pmValueUGM3 = PM_BASELINE_UG_M3 + ((pmVoltage - pmBaselineVoltage) * (100.0f / PM_SENSITIVITY));
  if (pmValueUGM3 < 0.0f) pmValueUGM3 = 0.0f;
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
  coValuePPM = CO_DISPLAY_BASELINE_PPM * powf(ratio, CO_RESPONSE_EXPONENT);
  coValueUGM3 = coValuePPM * CO_UG_M3_PER_PPM;
}

void updateLEDs(bool pmOK, bool mqOK) {
  if (pmOK && mqOK) {
    validCount++;
    invalidCount = 0;
  } else {
    validCount = 0;
    invalidCount++;
  }

  if (validCount >= 8) {
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(YELLOW_LED_PIN, LOW);
  } else if (invalidCount >= 3) {
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(YELLOW_LED_PIN, HIGH);
  }
}

void printReadings(float pmVoltage, float mqVoltage, bool pmOK, bool mqOK) {
  Serial.println("------------------------------");
  Serial.print("PM voltage: ");
  if (isfinite(pmVoltage)) {
    Serial.print(pmVoltage, 4);
    Serial.print(" V | ");
    Serial.println(pmOK ? "VALID" : "INVALID");
  } else {
    Serial.println("GAGAL DIBACA");
  }

  if (pmOK) {
    Serial.print("PM: ");
    Serial.print(pmValueUGM3, 2);
    Serial.println(" ug/m3");
  } else {
    Serial.println("PM: Sensor tidak valid");
  }

  Serial.print("MQ-7 voltage: ");
  if (isfinite(mqVoltage)) {
    Serial.print(mqVoltage, 4);
    Serial.print(" V | ");
    Serial.println(mqOK ? "VALID" : "INVALID");
  } else {
    Serial.println("GAGAL DIBACA");
  }

  if (mqOK && isfinite(coValuePPM) && isfinite(coValueUGM3)) {
    Serial.print("CO relatif: ");
    Serial.print(coValuePPM, 2);
    Serial.println(" ppm-ekuivalen");

    Serial.print("CO relatif: ");
    Serial.print(coValueUGM3, 2);
    Serial.println(" ug/m3-ekuivalen");
  } else {
    Serial.println("CO: Sensor tidak valid");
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
  delay(200);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 20000) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println();
    Serial.print("WiFi terhubung! IP: ");
    Serial.println(WiFi.localIP());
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

  HTTPClient http;
  bool isHttps = String(SERVER_URL).startsWith("https://");

  WiFiClientSecure secureClient;
  WiFiClient standardClient;

  if (isHttps) {
    secureClient.setInsecure();
    secureClient.setBufferSizes(1024, 1024);
    secureClient.setTimeout(4000);
    http.begin(secureClient, SERVER_URL);
  } else {
    standardClient.setTimeout(4000);
    http.begin(standardClient, SERVER_URL);
  }

  http.setTimeout(4000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("ngrok-skip-browser-warning", "true");

  String payload = "{";
  payload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"pm25\":"        + String(sendPm25, 2) + ",";
  payload += "\"co\":"          + String(sendCo, 2);
  payload += "}";

  int httpCode = http.POST(payload);

  Serial.print("[Kirim] Status: ");
  Serial.print(httpCode);

  if (httpCode > 0) {
    Serial.print(" | Response: ");
    Serial.println(http.getString());
  } else {
    Serial.println(" | Error: " + http.errorToString(httpCode));
  }

  http.end();
  if (isHttps) {
    secureClient.stop();
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(PM_LED_PIN,     OUTPUT);
  pinMode(GREEN_LED_PIN,  OUTPUT);
  pinMode(YELLOW_LED_PIN, OUTPUT);

  digitalWrite(PM_LED_PIN,     HIGH);
  digitalWrite(GREEN_LED_PIN,  LOW);
  digitalWrite(YELLOW_LED_PIN, HIGH);

  Wire.begin(D2, D1);
  Wire.setClock(100000);

  delay(100);

  connectWiFi();
  calibrateBaseline();

  validCount   = 0;
  invalidCount = 0;
  lastSendTime = millis();
}

void loop() {
  unsigned long startTime = millis();

  float pmVoltage = readPMVoltage();
  float mqVoltage = readADSVoltage(ADS_MQ7_CONFIG);

  bool pmOK = isfinite(pmVoltage) && pmVoltage >= 0.80f && pmVoltage <= 3.30f;
  bool mqOK = isfinite(mqVoltage) && mqVoltage >= 0.45f && mqVoltage <= 3.30f && isfinite(coBaselineVoltage);

  if (pmOK) {
    updatePM(pmVoltage);
  } else {
    pmValueUGM3 = NAN;
  }

  if (mqOK) {
    updateCO(mqVoltage);
  } else {
    coValuePPM  = NAN;
    coValueUGM3 = NAN;
  }

  updateLEDs(pmOK, mqOK);
  printReadings(pmVoltage, mqVoltage, pmOK, mqOK);

  if (millis() - lastSendTime >= SEND_INTERVAL_MS) {
    sendDataToServer();
    lastSendTime = millis();
  }

  while (millis() - startTime < SAMPLE_INTERVAL_MS) {
    delay(1);
  }
}
