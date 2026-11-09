% =========================================================================
% SCRIPT PEMBUATAN & PENGUJIAN FUZZY MAMDANI KUALITAS UDARA
% Terkalibrasi dengan Permen LHK No. 14 Tahun 2020
% Menggunakan partisi kontinu tumpang-tindih untuk defuzzifikasi halus
% =========================================================================

% 1. Inisialisasi Mamdani FIS
fis = mamfis('Name', 'kualitas_udara', ...
             'AndMethod', 'min', ...
             'OrMethod', 'max', ...
             'ImplicationMethod', 'min', ...
             'AggregationMethod', 'max', ...
             'DefuzzificationMethod', 'centroid');

% 2. Input 1: PM2.5 (0 - 500 ug/m3)
fis = addInput(fis, [0 500], 'Name', 'PM25');
fis = addMF(fis, 'PM25', 'trapmf', [0 0 15.5 35.5], 'Name', 'Baik');
fis = addMF(fis, 'PM25', 'trimf', [0 35.5 102.9], 'Name', 'Sedang');
fis = addMF(fis, 'PM25', 'trimf', [35.5 102.9 200.4], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'PM25', 'trimf', [102.9 200.4 375.2], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'PM25', 'trapmf', [200.4 375.2 500 500], 'Name', 'Berbahaya');

% 3. Input 2: CO (0 - 45000 ug/m3)
fis = addInput(fis, [0 45000], 'Name', 'CO');
fis = addMF(fis, 'CO', 'trapmf', [0 0 4000 6000], 'Name', 'Baik');
fis = addMF(fis, 'CO', 'trimf', [0 6000 11500], 'Name', 'Sedang');
fis = addMF(fis, 'CO', 'trimf', [6000 11500 22500], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'CO', 'trimf', [11500 22500 37500], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'CO', 'trapmf', [22500 37500 45000 45000], 'Name', 'Berbahaya');

% 4. Output: Skor_Kualitas_Udara (0 - 500)
fis = addOutput(fis, [0 500], 'Name', 'Skor_Kualitas_Udara');
fis = addMF(fis, 'Skor_Kualitas_Udara', 'trapmf', [0 0 25 50], 'Name', 'Baik');
fis = addMF(fis, 'Skor_Kualitas_Udara', 'trimf', [25 75 125], 'Name', 'Sedang');
fis = addMF(fis, 'Skor_Kualitas_Udara', 'trimf', [75 150 225], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'Skor_Kualitas_Udara', 'trimf', [150 250 350], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'Skor_Kualitas_Udara', 'trapmf', [300 400 500 500], 'Name', 'Berbahaya');

% 5. 25 Matriks Aturan (Mamdani MAX Severity)
% Format: [Input1_MF, Input2_MF, Output_MF, Weight, Connection(1=AND)]
ruleList = [
    1 1 1 1 1;
    1 2 2 1 1;
    1 3 3 1 1;
    1 4 4 1 1;
    1 5 5 1 1;
    2 1 2 1 1;
    2 2 2 1 1;
    2 3 3 1 1;
    2 4 4 1 1;
    2 5 5 1 1;
    3 1 3 1 1;
    3 2 3 1 1;
    3 3 3 1 1;
    3 4 4 1 1;
    3 5 5 1 1;
    4 1 4 1 1;
    4 2 4 1 1;
    4 3 4 1 1;
    4 4 4 1 1;
    4 5 5 1 1;
    5 1 5 1 1;
    5 2 5 1 1;
    5 3 5 1 1;
    5 4 5 1 1;
    5 5 5 1 1;
];

fis = addRule(fis, ruleList);

% 6. Simpan ke file .fis
writeFIS(fis, 'kualitas_udara.fis');
disp('File kualitas_udara.fis berhasil dibuat!');

% 7. Buka Fuzzy Logic Designer App
fuzzyLogicDesigner(fis);
