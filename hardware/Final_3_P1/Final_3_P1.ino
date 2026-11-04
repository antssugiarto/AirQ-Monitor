#include <Wire.h>
#include <math.h>
#include <user_interface.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>

const char* WIFI_SSID     = "Sianindo";
const char* WIFI_PASSWORD = "laliikaku";
const char* SERVER_URL    = "https://airqmonitor-id.vercel.app/api/sensor-data";
const char* DEVICE_ID     = "TQUI2YQR90";

const uint8_t PM_LED_PIN     = D5;
const uint8_t GREEN_LED_PIN  = D6;
const uint8_t YELLOW_LED_PIN = D7;

const uint8_t  ADS_ADDR       = 0x48;
const uint16_t ADS_MQ7_CONFIG = 0xC3E3;
const uint16_t ADS_GP_CONFIG  = 0xD3E3;
const float    ADS_LSB_V      = 0.000125f;

const float PM_SENSITIVITY        = 0.35f;
const float PM_BASELINE_UG_M3     = 25.0f;
const float PM_MAX_UG_M3          = 2000.0f;
const float PM_MIN_VALID_VOLTAGE  = 0.40f;
const float PM_MAX_VALID_VOLTAGE  = 3.30f;

const float MQ7_VC                = 5.0f;
const float MQ7_RL_OHM            = 2000.0f;
const float MQ7_R0_OHM            = 1454.4f;
const float CO_CURVE_A            = 100.0f;
const float CO_CURVE_B            = -1.5f;
const float CO_UG_M3_PER_PPM      = 1145.0f;
const float MQ7_MIN_VALID_VOLTAGE = 0.35f;
const float MQ7_MAX_VALID_VOLTAGE = 4.00f;

const float CO_DISPLAY_BASELINE_PPM = 0.48f;
const float CO_BASELINE_RATIO_MAX   = 1.08f;
const float CO_RESPONSE_EXPONENT    = 20.0f;
const float CO_MAX_UG_M3            = 200000.0f;

const unsigned long WARMUP_TIME_MS        = 30000UL;
const unsigned long SAMPLE_INTERVAL_MS    = 1000UL;
const unsigned long SEND_INTERVAL_MS      = 5000UL;
const unsigned long RECOVERY_STABILIZE_MS = 10000UL;
const int           BASELINE_SAMPLES      = 30;

float pmBaselineVoltage = 0.0f;
float coBaselineVoltage = NAN;

float pmValueUGM3 = 0.0f;
float coValuePPM  = 0.0f;
float coValueUGM3 = 0.0f;

bool needsStabilization      = false;
bool isStabilizing           = false;
unsigned long stabilizeStartTime = 0;
int invalidConsecutiveCount  = 0;
int validConsecutiveCount    = 10;
bool systemIsHealthy         = true;
bool lastKnownGoodState      = true;

unsigned long lastSendTime = 0;

float readADSVoltage(uint16_t config) {
  for (int attempt = 0; attempt < 3; attempt++) {
    Wire.beginTransmission(ADS_ADDR);
    Wire.write(0x01);
    Wire.write((uint8_t)(config >> 8));
    Wire.write((uint8_t)(config & 0xFF));
    if (Wire.endTransmission() != 0) {
      delay(1);
      continue;
    }

    delay(3);

    Wire.beginTransmission(ADS_ADDR);
    Wire.write(0x00);
    if (Wire.endTransmission() != 0) {
      delay(1);
      continue;
    }

    if (Wire.requestFrom((uint8_t)ADS_ADDR, (uint8_t)2) == 2) {
      uint16_t rawBits = ((uint16_t)Wire.read() << 8) | (uint16_t)Wire.read();
      float voltage = (float)((int16_t)rawBits) * ADS_LSB_V;
      if (voltage > 0.05f || attempt == 2) {
        return voltage;
      }
    }
    delay(1);
  }
  return NAN;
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

  for (int s = WARMUP_TIME_MS / 1000; s > 0; s--) {
    delay(1000);
    yield();
    ESP.wdtFeed();
  }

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

    delay(1000);
    yield();
    ESP.wdtFeed();
  }

  pmBaselineVoltage = (countPM > 0) ? (sumPM / countPM) : 0.0f;
  coBaselineVoltage = (countCO > 0) ? (sumCO / countCO) : NAN;

  if (countPM > 0 && countCO > 0) {
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(YELLOW_LED_PIN, LOW);
  } else {
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(YELLOW_LED_PIN, HIGH);
  }
}

void updatePM(float pmVoltage) {
  if (pmBaselineVoltage <= 0.001f) {
    pmValueUGM3 = PM_BASELINE_UG_M3;
    return;
  }

  if (pmVoltage >= pmBaselineVoltage) {
    float deltaV = pmVoltage - pmBaselineVoltage;
    pmValueUGM3 = PM_BASELINE_UG_M3 + (deltaV * (100.0f / PM_SENSITIVITY));
  } else {
    float ratio = pmVoltage / pmBaselineVoltage;
    pmValueUGM3 = PM_BASELINE_UG_M3 * ratio;
    if (pmValueUGM3 < 5.0f) pmValueUGM3 = 5.0f;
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

  if (ratio <= CO_BASELINE_RATIO_MAX) {
    coValuePPM = CO_DISPLAY_BASELINE_PPM * ratio;
    if (coValuePPM < 0.20f) coValuePPM = 0.20f;
  } else {
    float calcPPM = (CO_DISPLAY_BASELINE_PPM * CO_BASELINE_RATIO_MAX) *
                    powf(ratio / CO_BASELINE_RATIO_MAX, CO_RESPONSE_EXPONENT);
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

void updateLEDs(bool greenOn, bool yellowOn) {
  digitalWrite(GREEN_LED_PIN, greenOn ? HIGH : LOW);
  digitalWrite(YELLOW_LED_PIN, yellowOn ? HIGH : LOW);
}

void connectWiFi() {
  WiFi.persistent(false);
  WiFi.disconnect(true);
  delay(100);

  WiFi.mode(WIFI_STA);
  IPAddress local_IP(192, 168, 1, 200);
  IPAddress gateway(192, 168, 1, 1);
  IPAddress subnet(255, 255, 255, 0);
  IPAddress primaryDNS(8, 8, 8, 8);
  IPAddress secondaryDNS(1, 1, 1, 1);
  WiFi.config(local_IP, gateway, subnet, primaryDNS, secondaryDNS);

  WiFi.setAutoReconnect(true);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setOutputPower(18.0f);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    delay(500);
    yield();
  }
}

void sendDataToServer() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  float sendPm25 = isfinite(pmValueUGM3) ? pmValueUGM3 : 0.0f;
  float sendCo   = isfinite(coValueUGM3) ? coValueUGM3 : 0.0f;

  yield();
  ESP.wdtFeed();

  WiFiClientSecure* secureClient = new WiFiClientSecure();
  if (!secureClient) {
    return;
  }

  secureClient->setInsecure();
  secureClient->setBufferSizes(4096, 512);
  secureClient->setTimeout(3000);

  HTTPClient http;
  http.setTimeout(3000);
  http.setReuse(false);

  if (!http.begin(*secureClient, SERVER_URL)) {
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
  ESP.wdtFeed();
  ESP.wdtDisable();
  http.POST(payload);
  ESP.wdtEnable(WDTO_8S);
  yield();

  http.end();
  secureClient->stop();
  delete secureClient;
}

void setup() {
  system_update_cpu_freq(160);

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

  needsStabilization      = false;
  isStabilizing           = false;
  stabilizeStartTime      = 0;
  invalidConsecutiveCount = 0;
  validConsecutiveCount   = 10;
  systemIsHealthy         = true;
  lastKnownGoodState      = true;
  lastSendTime            = millis();
}

void loop() {
  unsigned long startTime = millis();

  float rawPM = readPMVoltage();
  float rawMQ = readADSVoltage(ADS_MQ7_CONFIG);

  bool pmSampleOK = isfinite(rawPM) && rawPM >= PM_MIN_VALID_VOLTAGE && rawPM <= PM_MAX_VALID_VOLTAGE;
  bool mqSampleOK = isfinite(rawMQ) && rawMQ >= MQ7_MIN_VALID_VOLTAGE && rawMQ <= MQ7_MAX_VALID_VOLTAGE && isfinite(coBaselineVoltage);
  bool rawSensorsOK = pmSampleOK && mqSampleOK;

  if (!rawSensorsOK) {
    validConsecutiveCount = 0;
    invalidConsecutiveCount++;

    if (invalidConsecutiveCount >= 3) {
      systemIsHealthy = false;
      updateLEDs(false, true);
      pmValueUGM3 = NAN;
      coValuePPM  = NAN;
      coValueUGM3 = NAN;
      isStabilizing = false;
    }

    if (invalidConsecutiveCount >= 7) {
      needsStabilization = true;
      stabilizeStartTime = 0;
    }

    if (lastKnownGoodState && !systemIsHealthy) {
      lastSendTime = millis() - SEND_INTERVAL_MS;
      lastKnownGoodState = false;
    }
  } else {
    invalidConsecutiveCount = 0;
    validConsecutiveCount++;

    if (validConsecutiveCount >= 2) {
      systemIsHealthy = true;
    }

    if (systemIsHealthy) {
      if (needsStabilization) {
        if (stabilizeStartTime == 0) {
          stabilizeStartTime = millis();
        }

        unsigned long elapsed = millis() - stabilizeStartTime;

        if (elapsed < RECOVERY_STABILIZE_MS) {
          isStabilizing = true;
          pmValueUGM3 = NAN;
          coValuePPM  = NAN;
          coValueUGM3 = NAN;
          updateLEDs(false, true);
        } else {
          needsStabilization = false;
          stabilizeStartTime = 0;
          isStabilizing      = false;

          updatePM(rawPM);
          updateCO(rawMQ);
          updateLEDs(true, false);
          lastKnownGoodState = true;
          lastSendTime = millis() - SEND_INTERVAL_MS;
        }
      } else {
        isStabilizing = false;
        updatePM(rawPM);
        updateCO(rawMQ);
        updateLEDs(true, false);

        if (!lastKnownGoodState) {
          lastKnownGoodState = true;
          lastSendTime = millis() - SEND_INTERVAL_MS;
        }
      }
    }
  }

  if (millis() - lastSendTime >= SEND_INTERVAL_MS) {
    sendDataToServer();
    lastSendTime = millis();
  }

  while (millis() - startTime < SAMPLE_INTERVAL_MS) {
    delay(1);
  }
}
