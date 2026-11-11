import {
  ACTIVITY_RECOMMENDATIONS,
  PERMEN_LHK_P14_2020,
  HEALTH_RISK_MAPPING,
  getPermenLhkFallbackNarrative,
  ADAPTIVE_PROTOCOLS,
  AdaptiveProtocolItem,
  HealthRiskLevel,
  Profile,
} from '@/lib/constants/recommendations'
import { findMatchingCache, getRecommendationByCacheKey, saveRecommendationCache } from '@/repositories/recommendations'

export type AiProviderName = 'gemini' | 'groq' | 'cache' | 'fallback_rule'

export type AiRecommendationInput = {
  status: string
  score: number
  pm25: number
  co: number
  dominantPollutant?: string | null
  resultId?: string        // Mode Regulasi: ID record air_quality_results (disimpan ke DB)
  cacheKey?: string        // Mode Waktu Nyata: rt_{deviceId}_{status}_{bucket} (disimpan ke DB)
}

export type AiRecommendationOutput = {
  narrative: string
  healthRiskLevel: HealthRiskLevel
  provider: AiProviderName
  recommendations: Record<Profile, string[]>
  protocols: Record<Profile, AdaptiveProtocolItem[]>
  cachedId?: string
}

interface ParsedAiResponse {
  narrative: string
  recommendations?: Partial<Record<Profile, string[]>>
  protocols?: Partial<Record<Profile, Array<{ title: string; desc: string }>>>
}

// Format system prompt dan user prompt untuk LLM

function buildSystemPrompt(): string {
  return `Anda adalah asisten AI resmi AirQ Monitor, sistem pemantauan kualitas udara terpercaya.
Tugas Anda menarasikan hasil klasifikasi mutu udara, pedoman resmi PERMEN LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020 (Lampiran II.B: "Penjelasan Mutu Udara"), serta protokol perlindungan pokok agar menjadi panduan yang komunikatif, manusiawi, elegan, dan menenangkan.

BATASAN MUTLAK:
1. DILARANG mengubah kategori status kualitas udara yang sudah ditentukan.
2. DILARANG menghitung ulang skor atau mengubah polutan dominan.
3. DILARANG membuat diagnosis medis pribadi.
4. DILARANG menggunakan kata-kata hiperbolis, emoji, atau basa-basi robotik.
5. Bidang "narrative" HARUS merangkum secara terpadu dalam 1 hingga 2 kalimat jernih: (a) kondisi mutu udara & polutan dominan, serta (b) intisari protokol perlindungan pokok.
6. Bidang "recommendations" HARUS memuat rekomendasi mitigasi praktis (3-4 butir per profil) yang disesuaikan dengan kegiatan sehari-hari tiap profil:
   - "general" (Umum): mobilitas harian di luar ruang, komuter/perjalanan, olahraga luar ruang.
   - "children" (Anak-Anak): bermain di luar rumah/sekolah, aktivitas fisik anak, sirkulasi ruang bermain.
   - "elderly" (Lansia): jalan santai pagi, istirahat di dalam ruangan, perhatian terhadap kelelahan atau sesak.
   - "pregnant" (Ibu Hamil): perlindungan saat keluar rumah, ventilasi bersih di rumah, aktivitas kehamilan yang aman.
   - "asthma" (Penderita Asma): kesiapan inhaler/obat pereda, menghindari pemicu polutan, penanganan dini gejala batuk/sesak.
7. Bidang "protocols" HARUS memuat 4 pilar protokol perlindungan resmi untuk masing-masing dari 5 profil. Judul ("title") pada masing-masing pilar HARUS PERSIS SAMA dengan standar baku:
   - "Masker & Proteksi Diri"
   - "Ventilasi & Ruangan"
   - "Mobilitas & Aktivitas Fisik"
   - "Pantauan Gejala & Tubuh"
   Deskripsi ("desc") pada masing-masing pilar dinarasikan kembali agar lebih natural, mengalir, dan aplikatif, namun substansinya tetap patuh sepenuhnya pada acuan baku protokol resmi yang diberikan.
8. Format keluaran HARUS berupa JSON murni dengan struktur persis seperti berikut:
{
  "narrative": "Ringkasan terpadu kondisi mutu udara dan protokol perlindungan pokok dalam 1-2 kalimat jernih.",
  "recommendations": {
    "general": ["poin 1", "poin 2", "poin 3"],
    "children": ["poin 1", "poin 2", "poin 3"],
    "elderly": ["poin 1", "poin 2", "poin 3"],
    "pregnant": ["poin 1", "poin 2", "poin 3"],
    "asthma": ["poin 1", "poin 2", "poin 3"]
  },
  "protocols": {
    "general": [
      { "title": "Masker & Proteksi Diri", "desc": "deskripsi naratif" },
      { "title": "Ventilasi & Ruangan", "desc": "deskripsi naratif" },
      { "title": "Mobilitas & Aktivitas Fisik", "desc": "deskripsi naratif" },
      { "title": "Pantauan Gejala & Tubuh", "desc": "deskripsi naratif" }
    ],
    "children": [
      { "title": "Masker & Proteksi Diri", "desc": "deskripsi naratif" },
      { "title": "Ventilasi & Ruangan", "desc": "deskripsi naratif" },
      { "title": "Mobilitas & Aktivitas Fisik", "desc": "deskripsi naratif" },
      { "title": "Pantauan Gejala & Tubuh", "desc": "deskripsi naratif" }
    ],
    "elderly": [
      { "title": "Masker & Proteksi Diri", "desc": "deskripsi naratif" },
      { "title": "Ventilasi & Ruangan", "desc": "deskripsi naratif" },
      { "title": "Mobilitas & Aktivitas Fisik", "desc": "deskripsi naratif" },
      { "title": "Pantauan Gejala & Tubuh", "desc": "deskripsi naratif" }
    ],
    "pregnant": [
      { "title": "Masker & Proteksi Diri", "desc": "deskripsi naratif" },
      { "title": "Ventilasi & Ruangan", "desc": "deskripsi naratif" },
      { "title": "Mobilitas & Aktivitas Fisik", "desc": "deskripsi naratif" },
      { "title": "Pantauan Gejala & Tubuh", "desc": "deskripsi naratif" }
    ],
    "asthma": [
      { "title": "Masker & Proteksi Diri", "desc": "deskripsi naratif" },
      { "title": "Ventilasi & Ruangan", "desc": "deskripsi naratif" },
      { "title": "Mobilitas & Aktivitas Fisik", "desc": "deskripsi naratif" },
      { "title": "Pantauan Gejala & Tubuh", "desc": "deskripsi naratif" }
    ]
  }
}`
}

function buildUserPrompt(input: AiRecommendationInput): string {
  const permenData = PERMEN_LHK_P14_2020[input.status] || {
    keterangan: 'Kondisi kualitas udara termonitor.',
    apaYangHarusDilakukan: {
      setiapOrang: ['Sesuaikan aktivitas dengan kondisi udara.'],
      kelompokSensitif: ['Batasi aktivitas fisik di luar ruangan.'],
    },
  }

  const defaultProtocols = ADAPTIVE_PROTOCOLS[input.status] || ADAPTIVE_PROTOCOLS['Sedang']
  const protocolReferenceText = (['general', 'children', 'elderly', 'pregnant', 'asthma'] as Profile[])
    .map(p => {
      const items = defaultProtocols[p] || []
      return `Profil ${p}:\n` + items.map(item => `  - ${item.title}: ${item.desc}`).join('\n')
    })
    .join('\n\n')

  return `Kondisi Kualitas Udara Terkini:
- Kategori Status: ${input.status}
- Nilai Skor Kualitas Udara: ${input.score.toFixed(1)}
- Konsentrasi PM2.5: ${input.pm25.toFixed(1)} µg/m³
- Konsentrasi CO: ${input.co.toFixed(1)} µg/m³
- Polutan Dominan: ${input.dominantPollutant || 'PM2.5'}

Pedoman Baku Permen LHK No. 14/2020 (Lampiran II.B):
- Keterangan Kondisi: "${permenData.keterangan}"
- Tindakan Resmi Setiap Orang: ${JSON.stringify(permenData.apaYangHarusDilakukan.setiapOrang)}
- Tindakan Resmi Kelompok Sensitif: ${JSON.stringify(permenData.apaYangHarusDilakukan.kelompokSensitif)}

Patokan Acuan Protokol Perlindungan Resmi:
${protocolReferenceText}

Instruksi:
1. Pada bidang "narrative", buat ringkasan terpadu 1-2 kalimat yang memadukan kondisi mutu udara dengan intisari protokol perlindungan.
2. Pada bidang "recommendations", susun rekomendasi mitigasi praktis dengan 3 hingga 4 poin tindakan untuk masing-masing dari 5 profil.
3. Pada bidang "protocols", narasikan kembali deskripsi 4 pilar protokol resmi untuk ke-5 profil di atas agar bahasanya lebih natural dan mudah dipahami, dengan tetap mempertahankan judul pilar persis sama dan kepatuhan substansi pada patokan acuan di atas.`
}

// Provider 1: Google Gemini (Primary)

async function callGemini(input: AiRecommendationInput): Promise<ParsedAiResponse | null> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey || apiKey.trim() === '' || apiKey.startsWith('GANTI')) {
    return null
  }

  const prompt = `${buildSystemPrompt()}\n\n${buildUserPrompt(input)}`
  const models = [
    'gemini-3.1-flash-lite',
    'gemini-flash-latest',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
  ]

  for (const model of models) {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 6000)

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!res.ok) {
        console.warn(`[AI Gemini] Model ${model} returned status ${res.status}`)
        continue
      }

      const json = await res.json()
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text
      if (rawText) {
        const parsed = JSON.parse(rawText)
        if (parsed.narrative && typeof parsed.narrative === 'string') {
          return parsed
        }
      }
    } catch (err: unknown) {
      clearTimeout(timeoutId)
      const errorObj = err as { name?: string; message?: string }
      if (errorObj?.name === 'AbortError') {
        console.warn(`[AI Gemini] Model ${model} timeout after 6s`)
        continue
      }
      console.warn(`[AI Gemini] Error with model ${model}:`, errorObj?.message)
    }
  }

  return null
}

// Provider 2: Groq Cloud (Fallback)

async function callGroq(input: AiRecommendationInput): Promise<ParsedAiResponse | null> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey || apiKey.trim() === '' || apiKey.startsWith('GANTI')) {
    return null
  }

  const models = [
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-20b',
  ]

  for (const model of models) {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 6000)

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: buildSystemPrompt() },
            { role: 'user', content: buildUserPrompt(input) },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.3,
        }),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!res.ok) {
        console.warn(`[AI Groq] Model ${model} returned status ${res.status}`)
        continue
      }

      const data = await res.json()
      const rawContent = data?.choices?.[0]?.message?.content
      if (rawContent) {
        const parsed = JSON.parse(rawContent)
        if (parsed.narrative && typeof parsed.narrative === 'string') {
          return parsed
        }
      }
    } catch (err: unknown) {
      clearTimeout(timeoutId)
      const errorObj = err as { name?: string; message?: string }
      if (errorObj?.name === 'AbortError') {
        console.warn(`[AI Groq] Model ${model} timeout after 6s`)
        continue
      }
      console.warn(`[AI Groq] Error with model ${model}:`, errorObj?.message)
    }
  }

  return null
}

// Validasi narasi AI

function isValidAiOutput(status: string, parsed: ParsedAiResponse): boolean {
  if (!parsed.narrative || parsed.narrative.trim().length < 25) return false

  const textLower = parsed.narrative.toLowerCase()

  // Cegah kontradiksi ekstrem
  if (status === 'Baik' && (textLower.includes('sangat berbahaya') || textLower.includes('hindari semua aktivitas'))) {
    return false
  }
  if (status === 'Berbahaya' && (textLower.includes('sangat baik') || textLower.includes('bebas berolahraga'))) {
    return false
  }

  return true
}

function mergeProtocolsWithFallback(
  aiProtocols: Partial<Record<Profile, Array<{ title: string; desc: string }>>> | undefined,
  defaultProtocols: Record<Profile, AdaptiveProtocolItem[]>
): Record<Profile, AdaptiveProtocolItem[]> {
  const result: Record<Profile, AdaptiveProtocolItem[]> = { ...defaultProtocols }
  const profileKeys: Profile[] = ['general', 'children', 'elderly', 'pregnant', 'asthma']

  for (const prof of profileKeys) {
    const aiItems = aiProtocols?.[prof]
    const defaults = defaultProtocols[prof] || []
    if (Array.isArray(aiItems) && aiItems.length > 0) {
      result[prof] = defaults.map((defItem) => {
        const matchedAi = aiItems.find(
          ai => ai.title?.trim().toLowerCase() === defItem.title.trim().toLowerCase()
        )
        if (matchedAi && matchedAi.desc && matchedAi.desc.trim().length > 10) {
          return { title: defItem.title, desc: matchedAi.desc.trim() }
        }
        return defItem
      })
    } else {
      result[prof] = defaults
    }
  }
  return result
}

// Pipeline rekomendasi utama (Cache -> Gemini -> Groq -> Rule fallback)

export async function generateAiRecommendation(
  input: AiRecommendationInput
): Promise<AiRecommendationOutput> {
  const healthRiskLevel = HEALTH_RISK_MAPPING[input.status] || 'medium'
  const defaultRecs = ACTIVITY_RECOMMENDATIONS[input.status] || ACTIVITY_RECOMMENDATIONS['Sedang']
  const defaultProtocols = ADAPTIVE_PROTOCOLS[input.status] || ADAPTIVE_PROTOCOLS['Sedang']

  // 1. Kondisi "Mengumpulkan data": Langsung berikan informasi pengumpulan data tanpa panggil AI
  if (input.status === 'Mengumpulkan data') {
    return {
      narrative: getPermenLhkFallbackNarrative('Mengumpulkan data'),
      healthRiskLevel: 'low',
      provider: 'fallback_rule',
      recommendations: defaultRecs,
      protocols: defaultProtocols,
    }
  }

  // 2. Cek Cache Database by cache_key (Mode Waktu Nyata)
  if (input.cacheKey) {
    try {
      const rtCached = await getRecommendationByCacheKey(input.cacheKey)
      if (rtCached?.ai_narrative) {
        const isRiskMatch = !rtCached.health_risk_level || rtCached.health_risk_level === healthRiskLevel
        if (isRiskMatch) {
          return {
            narrative: rtCached.ai_narrative,
            healthRiskLevel: (rtCached.health_risk_level as HealthRiskLevel) || healthRiskLevel,
            provider: 'cache',
            recommendations: (rtCached.recommendations as Record<Profile, string[]>) || defaultRecs,
            protocols: (rtCached.protocols as Record<Profile, AdaptiveProtocolItem[]>) || defaultProtocols,
            cachedId: rtCached.id,
          }
        }
      }
    } catch (err) {
      console.error('[AI Service] Error cek cache_key, melanjutkan ke provider:', err)
    }
  }

  // 3. Cek Cache Database: Jika kondisi serupa sudah pernah dinarasikan, gunakan cache langsung
  try {
    const cached = await findMatchingCache(
      input.status,
      input.dominantPollutant,
      input.score
    )

    if (cached && cached.ai_narrative) {
      const cachedProtocols = (cached.protocols as Record<Profile, AdaptiveProtocolItem[]>) || defaultProtocols

      // Jika dipanggil dalam mode Waktu Nyata dengan cacheKey, simpan asosiasi cache_key agar SSR berikutnya langsung menemukannya
      if (input.cacheKey) {
        saveRecommendationCache({
          cache_key: input.cacheKey,
          ai_narrative: cached.ai_narrative,
          recommendations: (cached.recommendations as Record<Profile, string[]>) || defaultRecs,
          protocols: cachedProtocols,
          health_risk_level: cached.health_risk_level || healthRiskLevel,
        }).catch(err => console.error('[AI Service] Error caching matched cacheKey:', err))
      }

      return {
        narrative: cached.ai_narrative,
        healthRiskLevel: (cached.health_risk_level as HealthRiskLevel) || healthRiskLevel,
        provider: 'cache',
        recommendations: (cached.recommendations as Record<Profile, string[]>) || defaultRecs,
        protocols: cachedProtocols,
        cachedId: cached.id,
      }
    }
  } catch (err) {
    console.error('[AI Service] Error pengecekan cache, melanjutkan ke provider:', err)
  }

  // 4. Provider Utama: Google Gemini
  let aiResult: ParsedAiResponse | null = null
  let providerUsed: AiProviderName = 'gemini'

  aiResult = await callGemini(input)

  // 5. Provider Sekunder: Groq (Fallback jika Gemini limit/gagal)
  if (!aiResult || !isValidAiOutput(input.status, aiResult)) {
    if (aiResult) console.warn('[AI Service] Narasi Gemini gagal validasi, mencoba Groq...')
    aiResult = await callGroq(input)
    providerUsed = 'groq'
  }

  // 6. Jika provider AI berhasil menghasilkan output valid
  if (aiResult && isValidAiOutput(input.status, aiResult)) {
    // Gabungkan rekomendasi per profil dengan fallback default jika ada profil kosong
    const finalRecs: Record<Profile, string[]> = {
      general:  aiResult.recommendations?.general?.length  ? aiResult.recommendations.general  : defaultRecs.general,
      children: aiResult.recommendations?.children?.length ? aiResult.recommendations.children : defaultRecs.children,
      elderly:  aiResult.recommendations?.elderly?.length  ? aiResult.recommendations.elderly  : defaultRecs.elderly,
      pregnant: aiResult.recommendations?.pregnant?.length ? aiResult.recommendations.pregnant : defaultRecs.pregnant,
      asthma:   aiResult.recommendations?.asthma?.length   ? aiResult.recommendations.asthma   : defaultRecs.asthma,
    }

    // Gabungkan protokol perlindungan per profil dengan fallback default jika ada pilar kosong
    const finalProtocols = mergeProtocolsWithFallback(aiResult.protocols, defaultProtocols)

    // Simpan ke tabel recommendation_cache (baik mode Regulasi maupun Waktu Nyata)
    if (input.resultId || input.cacheKey) {
      try {
        const saved = await saveRecommendationCache({
          result_id: input.resultId,
          cache_key: input.cacheKey,
          ai_narrative: aiResult.narrative,
          recommendations: finalRecs,
          protocols: finalProtocols,
          health_risk_level: healthRiskLevel,
        })

        return {
          narrative: aiResult.narrative,
          healthRiskLevel,
          provider: providerUsed,
          recommendations: finalRecs,
          protocols: finalProtocols,
          cachedId: saved.id,
        }
      } catch (saveErr) {
        console.error('[AI Service] Gagal menyimpan ke cache database:', saveErr)
      }
    }

    return {
      narrative: aiResult.narrative,
      healthRiskLevel,
      provider: providerUsed,
      recommendations: finalRecs,
      protocols: finalProtocols,
    }
  }

  // 7. Fallback Akhir: Aturan Deterministik Permen LHK No. 14/2020 (tidak disimpan ke cache agar AI tetap bisa generate saat online)
  const fallbackNarrative = getPermenLhkFallbackNarrative(input.status)

  return {
    narrative: fallbackNarrative,
    healthRiskLevel,
    provider: 'fallback_rule',
    recommendations: defaultRecs,
    protocols: defaultProtocols,
  }
}

