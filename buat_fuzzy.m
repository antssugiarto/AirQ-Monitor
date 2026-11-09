% =========================================================================
% SCRIPT PEMBUATAN & PENGUJIAN FUZZY MAMDANI KUALITAS UDARA
% Terkalibrasi dengan Permen LHK No. 14 Tahun 2020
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
fis = addMF(fis, 'PM25', 'trapmf', [0 0 14 17], 'Name', 'Baik');
fis = addMF(fis, 'PM25', 'trapmf', [14 17 49.9 60.9], 'Name', 'Sedang');
fis = addMF(fis, 'PM25', 'trapmf', [49.9 60.9 135.4 165.4], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'PM25', 'trapmf', [135.4 165.4 225.4 275.4], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'PM25', 'trapmf', [225.4 275.4 500 500], 'Name', 'Berbahaya');

% 3. Input 2: CO (0 - 45000 ug/m3)
fis = addInput(fis, [0 45000], 'Name', 'CO');
fis = addMF(fis, 'CO', 'trapmf', [0 0 3600 4400], 'Name', 'Baik');
fis = addMF(fis, 'CO', 'trapmf', [3600 4400 7200 8800], 'Name', 'Sedang');
fis = addMF(fis, 'CO', 'trapmf', [7200 8800 13500 16500], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'CO', 'trapmf', [13500 16500 27000 33000], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'CO', 'trapmf', [27000 33000 45000 45000], 'Name', 'Berbahaya');

% 4. Output: Status_ISPU (0 - 500)
fis = addOutput(fis, [0 500], 'Name', 'Status_ISPU');
fis = addMF(fis, 'Status_ISPU', 'trapmf', [0 0 25 50], 'Name', 'Baik');
fis = addMF(fis, 'Status_ISPU', 'trimf', [50 75 100], 'Name', 'Sedang');
fis = addMF(fis, 'Status_ISPU', 'trimf', [100 150 200], 'Name', 'Tidak_Sehat');
fis = addMF(fis, 'Status_ISPU', 'trimf', [200 250 300], 'Name', 'Sangat_Tidak_Sehat');
fis = addMF(fis, 'Status_ISPU', 'trapmf', [300 400 500 500], 'Name', 'Berbahaya');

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
