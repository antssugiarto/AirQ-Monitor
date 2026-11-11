export type Profile = 'general' | 'children' | 'elderly' | 'pregnant' | 'asthma'

export type HealthRiskLevel = 'low' | 'medium' | 'high' | 'critical'

export type RecommendationMapping = {
  [status: string]: {
    [K in Profile]: string[]
  }
}

export const profiles = [
  { id: 'general',  label: 'Umum' },
  { id: 'children', label: 'Anak-Anak' },
  { id: 'elderly',  label: 'Lansia' },
  { id: 'pregnant', label: 'Ibu Hamil' },
  { id: 'asthma',   label: 'Asma' },
]

/**
 * Rujukan resmi Lampiran II Bagian B Permen LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020:
 * "Penjelasan Nilai ISPU"
 */
export const PERMEN_LHK_P14_2020: Record<
  string,
  {
    keterangan: string
    apaYangHarusDilakukan: {
      setiapOrang: string[]
      kelompokSensitif: string[]
    }
  }
> = {
  'Baik': {
    keterangan:
      'Tingkat kualitas udara yang sangat baik, tidak memberikan efek negatif terhadap manusia, hewan, dan tumbuhan.',
    apaYangHarusDilakukan: {
      setiapOrang: ['Sangat baik melakukan kegiatan di luar.'],
      kelompokSensitif: ['Sangat baik melakukan kegiatan di luar.'],
    },
  },
  'Sedang': {
    keterangan:
      'Tingkat kualitas udara masih dapat diterima pada kesehatan manusia, hewan dan tumbuhan.',
    apaYangHarusDilakukan: {
      setiapOrang: ['Masih dapat beraktivitas di luar.'],
      kelompokSensitif: ['Kurangi aktivitas fisik yang terlalu lama atau berat.'],
    },
  },
  'Tidak Sehat': {
    keterangan:
      'Tingkat kualitas udara yang bersifat merugikan pada manusia, hewan dan tumbuhan.',
    apaYangHarusDilakukan: {
      setiapOrang: [
        'Mengurangi aktivitas fisik yang terlalu lama di luar ruangan.',
      ],
      kelompokSensitif: [
        'Boleh melakukan aktivitas di luar, tetapi mengambil rehat lebih sering dan melakukan aktivitas ringan.',
        'Amati gejala berupa batuk atau nafas sesak.',
        'Penderita asma harus mengikuti petunjuk kesehatan untuk asma dan menyimpan obat asma.',
        'Penderita penyakit jantung: gejala seperti palpitasi/jantung berdetak lebih cepat, sesak nafas, atau kelelahan yang tidak biasa mungkin mengindikasikan masalah serius.',
      ],
    },
  },
  'Sangat Tidak Sehat': {
    keterangan:
      'Tingkat kualitas udara yang dapat meningkatkan resiko kesehatan pada sejumlah segmen populasi yang terpapar.',
    apaYangHarusDilakukan: {
      setiapOrang: [
        'Hindari aktivitas fisik yang terlalu lama di luar ruangan, pertimbangkan untuk melakukan aktivitas di dalam ruangan.',
      ],
      kelompokSensitif: [
        'Hindari semua aktivitas di luar.',
        'Perbanyak aktivitas di dalam ruangan atau lakukan penjadwalan ulang pada waktu dengan kualitas udara yang baik.',
      ],
    },
  },
  'Berbahaya': {
    keterangan:
      'Tingkat kualitas udara yang dapat merugikan kesehatan serius pada populasi dan perlu penanganan cepat.',
    apaYangHarusDilakukan: {
      setiapOrang: ['Hindari semua aktivitas di luar.'],
      kelompokSensitif: [
        'Tetap di dalam ruangan dan hanya melakukan sedikit aktivitas.',
      ],
    },
  },
}

export const HEALTH_RISK_MAPPING: Record<string, HealthRiskLevel> = {
  'Baik': 'low',
  'Sedang': 'medium',
  'Tidak Sehat': 'high',
  'Sangat Tidak Sehat': 'critical',
  'Berbahaya': 'critical',
  'Mengumpulkan data': 'low',
}

/**
 * Rekomendasi per 5 profil fisik (Umum, Anak-Anak, Lansia, Ibu Hamil, Asma)
 * Diderivasikan dari pembagian "Setiap Orang" dan "Kelompok Sensitif" Permen LHK No. 14/2020.
 */
export const ACTIVITY_RECOMMENDATIONS: RecommendationMapping = {
  'Baik': {
    general:  ['Sangat baik untuk beraktivitas di luar ruangan.', 'Kualitas udara sangat bersih dan segar.', 'Nikmati waktu Anda di luar rumah.'],
    children: ['Sangat baik untuk bermain di luar ruangan.', 'Udara bersih, ideal untuk kegiatan fisik anak.', 'Buka jendela agar udara segar masuk.'],
    elderly:  ['Kondisi udara sangat sehat.', 'Sangat dianjurkan untuk berjalan-jalan di luar.', 'Udara segar sangat baik untuk pernapasan.'],
    pregnant: ['Kualitas udara optimal.', 'Aktivitas luar ruangan sangat aman dilakukan.', 'Udara segar sangat direkomendasikan.'],
    asthma:   ['Kualitas udara sangat baik.', 'Aman untuk beraktivitas tanpa khawatir debu atau polutan.', 'Ideal untuk olahraga ringan di luar ruangan.']
  },
  'Sedang': {
    general:  ['Kualitas udara masih dapat diterima.', 'Aman untuk beraktivitas di luar ruangan bagi sebagian besar orang.', 'Namun, kurangi aktivitas berat jika Anda mulai merasa tidak nyaman.'],
    children: ['Anak-anak masih bisa bermain di luar ruangan dengan aman.', 'Batasi waktu bermain jika anak memiliki sensitivitas berlebih.', 'Pastikan anak mencukupi kebutuhan minum air putih setelah beraktivitas fisik.'],
    elderly:  ['Lansia dapat beraktivitas normal dan jalan santai di luar.', 'Hindari rute dengan lalu lintas kendaraan yang sangat padat.', 'Namun jika merasa lelah, segera istirahat di dalam ruangan.'],
    pregnant: ['Aman untuk aktivitas normal dan jalan santai.', 'Hindari tempat-tempat dengan lalu lintas padat secara langsung.', 'Jaga hidrasi cairan tubuh secara teratur saat beraktivitas.'],
    asthma:   ['Orang dengan asma atau sensitif terhadap polusi sebaiknya mulai berhati-hati.', 'Pertimbangkan untuk membatasi aktivitas fisik berat di luar ruangan.', 'Pastikan obat-obatan pernapasan atau inhaler mudah dijangkau.']
  },
  'Tidak Sehat': {
    general:  ['Kualitas udara memburuk.', 'Kurangi aktivitas fisik terlalu lama atau terlalu berat di luar ruangan.', 'Gunakan masker saat bepergian ke luar.'],
    children: ['Kurangi aktivitas bermain di luar ruangan.', 'Pastikan anak-anak bermain di dalam ruangan tertutup dan bersih.', 'Gunakan masker khusus anak bila harus keluar.'],
    elderly:  ['Sangat disarankan bagi lansia untuk tetap berada di dalam ruangan.', 'Kurangi jalan-jalan atau olahraga di taman terbuka.', 'Tutup pintu dan jendela agar polusi tidak masuk.'],
    pregnant: ['Tetap di dalam rumah sebisa mungkin.', 'Polusi dapat berdampak tidak baik. Gunakan masker apabila harus keluar.', 'Pastikan ventilasi rumah menggunakan penyaring udara jika memungkinkan.'],
    asthma:   ['Hindari aktivitas di luar ruangan.', 'Pastikan obat-obatan pernapasan mudah dijangkau.', 'Gunakan air purifier di dalam rumah jika ada.']
  },
  'Sangat Tidak Sehat': {
    general:  ['Kualitas udara dapat merugikan kesehatan secara signifikan.', 'Sebaiknya hindari seluruh aktivitas luar ruangan.', 'Wajib menggunakan masker bersertifikasi N95 jika terpaksa keluar rumah.'],
    children: ['Larangan bermain di luar ruangan untuk anak-anak.', 'Kualitas udara sangat rentan memicu masalah pernapasan pada anak.', 'Jalankan air purifier di kamar anak.'],
    elderly:  ['Sangat berbahaya bagi kesehatan lansia.', 'Jangan keluar rumah sama sekali.', 'Pastikan kebutuhan diantar langsung ke rumah.'],
    pregnant: ['Tingkat bahaya bagi ibu hamil sangat tinggi.', 'Hindari keluar rumah dan pastikan sirkulasi udara dalam rumah bersih.'],
    asthma:   ['Kondisi udara darurat bagi penderita asma.', 'Jangan tinggalkan rumah. Siapkan inhaler dan obat-obatan asma setiap saat.', 'Segera hubungi dokter jika pernapasan mulai terasa terganggu.']
  },
  'Berbahaya': {
    general:  ['Kualitas udara sangat berbahaya bagi semua orang.', 'Tetap di dalam ruangan dengan pintu dan jendela tertutup rapat.', 'Gunakan masker N95 meskipun hanya sebentar di luar.'],
    children: ['Sangat berbahaya. Segala aktivitas harus di dalam ruangan.', 'Pastikan udara dalam rumah bebas dari asap dan debu tambahan.', 'Tutup celah ventilasi dan nyalakan pembersih udara dengan filter HEPA.'],
    elderly:  ['Kondisi kritis. Lansia wajib tetap di rumah tertutup.', 'Hindari udara luar sepenuhnya.', 'Segera hubungi tenaga medis bila mengalami sesak napas berat.'],
    pregnant: ['Kondisi udara sangat berisiko tinggi terhadap kehamilan.', 'Jangan keluar rumah sama sekali demi kesehatan.', 'Pastikan berada di ruangan berpenyaring udara dan pantau kesehatan secara intensif.'],
    asthma:   ['Risiko serangan asma sangat ekstrem.', 'Gunakan filter udara secara maksimal di dalam rumah.', 'Siapkan penanganan darurat pernapasan.']
  }
}

/**
 * Narasi fallback deterministik resmi berpedoman langsung pada Permen LHK No. 14/2020 Lampiran II.B.
 * Digunakan jika layanan AI belum terhubung atau sedang tidak tersedia.
 */
export function getPermenLhkFallbackNarrative(status: string): string {
  switch (status) {
    case 'Baik':
      return 'Kualitas udara berada pada kategori Sangat Baik tanpa risiko kesehatan. Maksimalkan ventilasi ruangan untuk sirkulasi udara segar alami dan manfaatkan kondisi ini untuk beraktivitas atau berolahraga di luar ruangan tanpa memerlukan masker pelindung.';
    case 'Sedang':
      return 'Kualitas udara dalam batas dapat diterima bagi masyarakat umum dengan ventilasi yang masih aman dibuka. Aktivitas harian dapat berjalan normal, namun kelompok sensitif disarankan mengenakan masker saat melintasi jalan raya padat dan memperhatikan respon pernapasan tubuh.';
    case 'Tidak Sehat':
      return 'Kualitas udara berada pada kategori Tidak Sehat yang berisiko mengganggu saluran pernapasan. Disarankan menutup rapat ventilasi ruangan serta mengoperasikan air purifier, wajib mengenakan masker respirator (N95/KF94) saat ke luar ruangan, dan alihkan olahraga fisik ke dalam rumah.';
    case 'Sangat Tidak Sehat':
      return 'Kualitas udara berada pada tingkat Sangat Tidak Sehat dengan risiko gangguan kesehatan akut. Hindari seluruh aktivitas luar ruangan, isolasi ruangan dengan penyaring HEPA menyala, dan kenakan respirator N95 kedap udara bila menghadapi situasi darurat di luar rumah.';
    case 'Berbahaya':
      return 'Kondisi darurat kualitas udara Berbahaya yang dapat merugikan kesehatan secara serius bagi seluruh populasi. Dilarang melakukan aktivitas di luar ruangan, segel seluruh celah ventilasi rumah, dan segera cari pertolongan medis jika timbul gejala sesak napas berat.';
    case 'Mengumpulkan data':
      return 'Sistem sedang menghimpun sampel polutan selama 24 jam pertama sesuai ketentuan regulasi resmi. Tetap jaga sirkulasi udara ruangan dan kenakan masker sederhana jika beraktivitas di area jalan berdebu.';
    default:
      return 'Tetap perhatikan respon tubuh, terapkan protokol perlindungan masker dan ventilasi ruangan sesuai kualitas udara sekitar.';
  }
}

export interface AdaptiveProtocolItem {
  title: string
  desc: string
}

export const ADAPTIVE_PROTOCOLS: Record<
  string,
  Record<Profile, AdaptiveProtocolItem[]>
> = {
  'Baik': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Masker tidak diperlukan di ruang terbuka. Anda dapat bernapas leluasa menikmati udara segar alami.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka seluruh jendela dan ventilasi rumah secara maksimal untuk pertukaran sirkulasi udara segar.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Kondisi sangat ideal untuk olahraga luar ruangan (jogging, bersepeda) tanpa batasan durasi.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Fungsi pernapasan optimal. Manfaatkan udara bersih untuk menjaga kebugaran stamina harian.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Bebas beraktivitas tanpa masker. Udara sangat aman bagi sistem pernapasan anak-anak.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka jendela ruang bermain dan kamar tidur agar sirkulasi udara bersih mengalir lancar.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Sangat baik untuk bermain di taman atau lapangan terbuka guna mendukung kebugaran motorik anak.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Respon tubuh anak sangat positif; cukup jaga hidrasi air putih secara teratur saat aktif bergerak.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Tidak wajib mengenakan masker saat beraktivitas santai di lingkungan terbuka.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka ventilasi kamar agar pertukaran oksigen alami membantu kesegaran paru-paru.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Sangat dianjurkan untuk jalan pagi santai dan senam kebugaran di ruang terbuka.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Pernapasan terasa lapang dan rileks. Pertahankan kebiasaan gerak fisik ringan secara konsisten.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Aman beraktivitas di luar rumah tanpa memerlukan masker penyaring partikulat.' },
      { title: 'Ventilasi & Ruangan', desc: 'Jaga sirkulasi kamar tetap segar dan terbuka untuk asupan oksigen alami yang optimal bagi janin.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Waktu ideal untuk jalan santai prenatal dan latihan relaksasi pernapasan di ruang terbuka hijau.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Tubuh dan janin menerima pasokan oksigen prima. Cukupi asupan cairan harian secara seimbang.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Udara bersih bebas dari pemicu partikulat debu. Masker pelindung polusi tidak diperlukan.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka sirkulasi rumah untuk membuang kelembapan berlebih atau debu terperangkap di dalam ruangan.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Aman berolahraga ringan hingga sedang di luar ruangan tanpa khawatir terpicu polusi udara.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Saluran napas stabil dan lega. Tetap simpan inhaler harian sebagai antisipasi kebiasaan rutin.' }
    ]
  },
  'Sedang': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Masker bersifat opsional. Dianjurkan menggunakan masker medis jika melintasi jalan raya padat.' },
      { title: 'Ventilasi & Ruangan', desc: 'Jendela dan ventilasi masih aman dibuka, terutama pada pagi dan siang hari saat udara mengalir.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Aktivitas luar ruangan normal tetap dapat berjalan; kurangi durasi olahraga berat jika mulai gerah.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Umumnya aman. Amati jika mata mulai terasa perih atau tenggorokan kering setelah perjalanan jauh.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker kain atau medis anak bila beraktivitas di dekat jalan raya atau area berdebu.' },
      { title: 'Ventilasi & Ruangan', desc: 'Ventilasi ruang bermain dapat dibuka normal; tutup sementara jika jalanan depan rumah berdebu.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Anak masih aman bermain di luar; selingi waktu bermain dengan istirahat dan minum air putih.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Perhatikan jika anak mulai bersin atau mengucek mata setelah bermain di luar ruangan.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker medis saat bepergian ke luar rumah atau berada di tempat umum yang ramai.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka jendela sebagian untuk sirkulasi; hindari membuka ventilasi yang menghadap langsung jalan raya.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Jalan santai masih diperbolehkan, namun batasi waktu dan kurangi rute yang banyak dilalui kendaraan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai rasa tenggorokan kering atau napas yang mulai memberat. Segera istirahat bila lelah.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Kenakan masker medis saat beraktivitas di luar rumah guna menyaring partikel debu jalanan.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pertahankan sirkulasi kamar tetap bersih dan sejuk; hindari paparan asap dapur atau rokok.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Aktivitas luar ruangan normal masih aman; pilih rute yang teduh dan rindang dengan pepohonan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Cukupi kebutuhan hidrasi harian untuk menjaga kelembapan mukosa saluran napas.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Disarankan memakai masker medis berpenyaring saat berada di luar ruangan atau dekat jalan raya.' },
      { title: 'Ventilasi & Ruangan', desc: 'Gunakan air purifier jika ruangan terasa berdebu; hindari menyalakan pendingin ruangan kotor.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Batasi aktivitas fisik berat di luar ruang; ambil jeda istirahat lebih sering dan jangan memaksakan diri.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai tenggorokan gatal atau batuk kecil. Pastikan obat pereda dan inhaler siap dijangkau.' }
    ]
  },
  'Tidak Sehat': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Wajib menggunakan masker respirator N95 atau KF94 yang terpasang rapat saat berada di luar ruangan.' },
      { title: 'Ventilasi & Ruangan', desc: 'Tutup rapat jendela dan pintu rumah. Operasikan air purifier atau filter pendingin ruangan.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Tunda olahraga berat di luar ruangan; alihkan ke latihan kardio atau senam di dalam ruangan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai iritasi mata, batuk kering, dan hidung tersumbat. Cuci wajah dan bilas hidung setelah keluar.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Pakaikan masker filtrasi tinggi khusus anak jika sangat terpaksa harus bepergian ke luar rumah.' },
      { title: 'Ventilasi & Ruangan', desc: 'Tutup rapat kamar tidur anak dan nyalakan pembersih udara dengan filter HEPA.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Hentikan kegiatan bermain di luar ruangan; arahkan aktivitas edukatif dan bermain di dalam rumah.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Amati tanda napas cepat, batuk kering, atau lesu pada anak. Berikan asupan air putih hangat.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker respirator N95 jika terpaksa keluar rumah untuk kebutuhan medis esensial.' },
      { title: 'Ventilasi & Ruangan', desc: 'Segel ventilasi dan celah pintu dari udara luar; ciptakan zona bersih di dalam rumah.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Hindari jalan pagi atau olahraga luar ruangan; lakukan peregangan sendi ringan di dalam rumah.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai keluhan dada sesak, lemas mendadak, atau jantung berdebar. Istirahat posisi duduk santai.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Wajib memakai masker N95 atau KF94 saat keluar rumah guna melindungi plasenta dan janin dari PM2.5.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pastikan sirkulasi kamar steril dari polutan; hindari obat nyamuk bakar, lilin, atau asap dapur.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Hindari mobilitas luar ruang yang tidak mendesak; lakukan relaksasi dan senam hamil di dalam ruangan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Perhatikan tanda pusing atau sesak napas. Istirahat di ruang berudara bersih dan cukupi cairan.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Kenakan masker N95 pas di wajah bila harus berpindah tempat, atau tetap isolasi diri di ruangan tertutup.' },
      { title: 'Ventilasi & Ruangan', desc: 'Tutup semua akses udara luar; operasikan air purifier pada kecepatan tinggi secara berkelanjutan.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Dilarang melakukan aktivitas fisik di luar; minimalkan kegiatan yang memicu tarikan napas dalam.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Siapkan inhaler dan bronkodilator di samping Anda. Waspadai bunyi mengi atau dada terasa menyempit.' }
    ]
  },
  'Sangat Tidak Sehat': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Wajib respirator N95/KF94 dengan kedap udara presisi. Masker kain atau medis biasa tidak memadai.' },
      { title: 'Ventilasi & Ruangan', desc: 'Tutup rapat semua ventilasi dan jendela; gunakan air purifier dengan filter HEPA murni non-stop.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Hindari semua aktivitas fisik luar ruangan; batasi keluar rumah hanya untuk urusan darurat penting.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai radang tenggorokan, batuk berdahak, dan napas pendek. Perbanyak air putih hangat.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Anak dilarang keluar rumah; pakaikan respirator anak jika dalam proses evakuasi darurat.' },
      { title: 'Ventilasi & Ruangan', desc: 'Kamar anak harus tertutup rapat dengan sirkulasi udara terfilter HEPA sepanjang hari.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Seluruh aktivitas luar ruangan ditiadakan; sekolah disarankan menerapkan pembelajaran daring.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai demam ringan karena iritasi polutan, napas tersengal-sengal, atau anak rewel lemas.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Dilarang keras melangkah ke luar rumah tanpa masker respirator medis bersertifikat.' },
      { title: 'Ventilasi & Ruangan', desc: 'Isolasi ruang istirahat lansia; pastikan tidak ada infiltrasi udara polusi dari celah bawah pintu.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Batasi pergerakan fisik di dalam rumah; hindari aktivitas yang membebani kinerja jantung.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai tanda sesak napas akut atau nyeri dada. Siapkan kontak faskes darurat terdekat.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Hindari paparan udara luar sama sekali; partikulat halus dapat menembus barrier plasenta.' },
      { title: 'Ventilasi & Ruangan', desc: 'Gunakan penyaring udara ruangan secara intensif; pastikan ventilasi dapur tidak masuk ke kamar.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Tinggallah di dalam ruangan tertutup sepenuhnya; istirahatkan fisik dan hindari stres lingkungan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai rasa lemas berlebih, pusing berdenyut, atau sesak. Segera hubungi dokter kandungan.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Kondisi darurat polusi; isolasi diri di ruangan terfilter, gunakan masker saat terpaksa berpindah ruang.' },
      { title: 'Ventilasi & Ruangan', desc: 'Ruangan harus bebas partikulat debu dan asap; hindari penggunaan pendingin ruangan tanpa filter bersih.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Dilarang beraktivitas fisik berat; posisikan tubuh santai setengah duduk untuk melancarkan napas.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Segera gunakan obat pencegah asma; jika timbul sesak akut yang tak mereda dengan inhaler, ke IGD.' }
    ]
  },
  'Berbahaya': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Tingkat bahaya ekstrem. Wajib masker respirator standar N95/N99/FFP2 bila berada di luar.' },
      { title: 'Ventilasi & Ruangan', desc: 'Karantina mandiri di dalam ruangan; segel ventilasi dengan penutup rapat dan jalankan pembersih udara.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Dilarang melakukan aktivitas luar ruang apa pun. Hindari perjalanan yang tidak berkaitan dengan penyelamatan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Risiko keracunan udara akut tinggi. Gejala pusing, mual, batuk hebat, dan perih mata membutuhkan pertolongan cepat.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Anak harus berada di ruangan terisolasi tertutup rapat; jangan biarkan terpapar udara terbuka sama sekali.' },
      { title: 'Ventilasi & Ruangan', desc: 'Ruang tidur harus dilengkapi pembersih udara bervolume tinggi dengan segel pintu kedap udara.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Seluruh aktivitas fisik dibatasi ketat di dalam ruang tidur/keluarga teraman.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Waspadai letargi (anak tampak lemas/tidak responsif), batuk parah, dan hidung kembang kempis. Segera ke dokter.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Kondisi darurat medis lingkungan; lansia wajib berada di zona aman dalam ruangan steril.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pastikan ruangan memiliki pasokan udara bersih terfiltrasi; hindari sirkulasi udara luar sekecil apa pun.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Istirahat total di tempat tidur atau sofa; minimalkan stres fisik dan psikologis.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Pantau saturasi oksigen jika memungkinkan. Serangan sesak atau nyeri dada adalah sinyal darurat faskes.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Bahaya kritis bagi kesehatan maternal dan janin. Tetap berada di ruang terisolasi penuh.' },
      { title: 'Ventilasi & Ruangan', desc: 'Operasikan air purifier pada mode maksimum tanpa jeda; jaga kebersihan udara kamar mutlak.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Batasi mobilitas; prioritaskan keselamatan diri dan hindari paparan udara luar sedetik pun.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Pantau gerakan janin secara saksama; jika terasa pusing hebat, kontraksi dini, atau sesak, segera cari bantuan medis.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Risiko serangan asma fatal. Tetap berada di ruang tertutup dengan filtrasi udara intensif.' },
      { title: 'Ventilasi & Ruangan', desc: 'Segel seluruh celah udara luar; pastikan ruangan bebas dari partikulat PM2.5, asap, dan bau menyengat.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Istirahat mutlak; hindari segala bentuk pemicu stres pernapasan.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Siapkan nebulizer atau inhaler dosis ganda sesuai instruksi dokter; hubungi layanan gawat darurat medis jika pernapasan memburuk.' }
    ]
  },
  'Mengumpulkan data': {
    general: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker medis sederhana saat melintasi jalan raya berdebu selama periode inisialisasi sensor.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pertahankan ventilasi udara ruangan tetap mengalir dengan sirkulasi yang seimbang.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Lakukan aktivitas fisik harian dengan tetap memperhatikan kebersihan lingkungan sekitar.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Dengarkan respon tubuh Anda; kurangi aktivitas luar jika merasa kurang nyaman atau berdebu.' }
    ],
    children: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker anak saat beraktivitas di luar jika lingkungan sekitar tampak berdebu.' },
      { title: 'Ventilasi & Ruangan', desc: 'Buka jendela kamar di pagi hari untuk pergantian udara segar.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Aktivitas bermain dapat berjalan normal sambil memantau kondisi cuaca sekitar.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Pastikan anak cukup minum air putih selama beraktivitas aktif.' }
    ],
    elderly: [
      { title: 'Masker & Proteksi Diri', desc: 'Kenakan masker bila jalan pagi di dekat area yang ramai kendaraan bermotor.' },
      { title: 'Ventilasi & Ruangan', desc: 'Jaga sirkulasi ruangan tetap nyaman dan tidak pengap.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Lakukan jalan santai atau senam ringan sesuai kenyamanan tubuh.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Istirahat jika tubuh mulai terasa lelah atau napas terasa berat.' }
    ],
    pregnant: [
      { title: 'Masker & Proteksi Diri', desc: 'Gunakan masker pelindung saat bepergian ke tempat umum atau jalan raya.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pastikan ruang istirahat memiliki pertukaran udara yang bersih dan bebas asap.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Lakukan aktivitas fisik ringan dan jalan santai dengan kecepatan nyaman.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Penuhi kebutuhan cairan dan hindari tempat-tempat dengan polusi pekat.' }
    ],
    asthma: [
      { title: 'Masker & Proteksi Diri', desc: 'Siapkan masker medis saat berada di luar ruangan berdebu.' },
      { title: 'Ventilasi & Ruangan', desc: 'Pastikan sirkulasi kamar bersih dan terbebas dari partikel debu halus.' },
      { title: 'Mobilitas & Aktivitas Fisik', desc: 'Sesuaikan intensitas gerak fisik dan hindari kelelahan berlebih.' },
      { title: 'Pantauan Gejala & Tubuh', desc: 'Selalu bawa inhaler atau obat pereda pernapasan ke mana pun Anda beraktivitas.' }
    ]
  }
}

export function getAdaptiveProtocols(status: string, profile: Profile): AdaptiveProtocolItem[] {
  const statusKey = ADAPTIVE_PROTOCOLS[status] ? status : 'Sedang'
  const profileKey = ADAPTIVE_PROTOCOLS[statusKey][profile] ? profile : 'general'
  return ADAPTIVE_PROTOCOLS[statusKey][profileKey]
}
