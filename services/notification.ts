import nodemailer from 'nodemailer'
import { insertNotificationLog } from '@/repositories/notifications'
import { DeviceStatus } from '@/types'

export interface AdminNotifParams {
  deviceId: string
  deviceName: string
  status: DeviceStatus
  message: string
  recipientEmail?: string | null
  telegramChatId?: string | null
}

const STATUS_COLOR: Record<DeviceStatus, string> = {
  'Aktif':      '#059669',
  'Nonaktif':   '#DC2626',
  'Bermasalah': '#D97706',
}

// Format template dan pengiriman email via Nodemailer

interface AdminAlertRecord {
  status: DeviceStatus
  timestamp: number
}

// Cache status terakhir untuk mencegah spam notifikasi
const lastAdminAlertRecord = new Map<string, AdminAlertRecord>()

function buildEmailHtml(p: AdminNotifParams): string {
  const color = STATUS_COLOR[p.status]
  const now   = new Date().toLocaleString('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  })

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Notifikasi Status Perangkat</title>
  <!-- Import Font Asli Sidebar (IBM Plex Mono) -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600;700&display=swap" rel="stylesheet">
</head>
<body style="margin: 0; padding: 0; background-color: #F7F5F2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F7F5F2; padding: 40px 20px;">
    <tr>
      <td align="center">
        <!-- Kartu Utama -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 520px; background-color: #FFFFFF; border: 1px solid #E5E2DC; border-collapse: separate; border-radius: 4px; overflow: hidden;">
          
          <!-- Header Logo & Brand (Persis Seperti Sidebar) -->
          <tr>
            <td style="padding: 24px 36px 20px; border-bottom: 1px solid #E5E2DC;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align: middle; padding-right: 10px; line-height: 1;">
                    <img src="https://tlykassjfpfsvwnidawn.supabase.co/storage/v1/object/public/assets/blogo.png" alt="Logo" width="22" height="22" style="display: block; border: 0; outline: none; text-decoration: none;" />
                  </td>
                  <td style="vertical-align: middle; line-height: 1;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.2em; color: #2A2A2A; text-transform: uppercase; display: inline-block;">
                      AirQ Monitor
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Konten Isi Pesan -->
          <tr>
            <td style="padding: 36px;">
              <h1 style="margin: 0 0 16px; font-size: 20px; font-weight: 700; color: #1A1816; letter-spacing: -0.02em; line-height: 1.3;">
                Notifikasi Status Perangkat
              </h1>
              
              <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: #595959;">
                Sistem mendeteksi pembaruan status operasional pada perangkat sensor pemantau kualitas udara berikut:
              </p>

              <!-- Tabel Rincian Status Perangkat -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border-collapse: collapse; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; width: 130px; vertical-align: middle;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; color: #8C8C8C; text-transform: uppercase;">ID Perangkat</span>
                  </td>
                  <td align="right" style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; vertical-align: middle;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 12px; color: #595959;">${p.deviceId}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; width: 130px; vertical-align: middle;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; color: #8C8C8C; text-transform: uppercase;">Perangkat</span>
                  </td>
                  <td align="right" style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; vertical-align: middle;">
                    <span style="font-size: 13px; font-weight: normal; color: #2A2A2A;">${p.deviceName}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; width: 130px; vertical-align: middle;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; color: #8C8C8C; text-transform: uppercase;">Status</span>
                  </td>
                  <td align="right" style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; vertical-align: middle;">
                    <span style="font-size: 13px; font-weight: 600; color: ${color};">${p.status}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; width: 130px; vertical-align: middle;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; color: #8C8C8C; text-transform: uppercase;">Waktu</span>
                  </td>
                  <td align="right" style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; vertical-align: middle;">
                    <span style="font-size: 13px; color: #595959;">${now} WIB</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; width: 130px; vertical-align: top;">
                    <span style="font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; color: #8C8C8C; text-transform: uppercase;">Keterangan</span>
                  </td>
                  <td align="right" style="padding: 12px 0; border-bottom: 1px solid #E5E2DC; vertical-align: top; max-width: 300px;">
                    <span style="font-size: 13px; color: #2A2A2A; line-height: 1.5;">${p.message}</span>
                  </td>
                </tr>
              </table>

              <!-- Peringatan Keamanan / Catatan Sistem -->
              <p style="margin: 20px 0 0; font-size: 12px; line-height: 1.6; color: #8C8C8C;">
                Email ini dikirimkan secara otomatis oleh sistem AirQ Monitor kepada administrator yang terdaftar. Jika status memerlukan tindakan teknis, silakan periksa perangkat di panel admin.
              </p>
            </td>
          </tr>

          <!-- Footer Resmi (Rata Tengah) -->
          <tr>
            <td align="center" style="padding: 20px 36px; background-color: #FAFAF8; border-top: 1px solid #E5E2DC; text-align: center;">
              <p style="margin: 0; font-family: 'IBM Plex Mono', Consolas, Monaco, monospace; font-size: 10px; color: #8C8C8C; letter-spacing: 0.15em; text-transform: uppercase; text-align: center;">
                &copy; 2026 AirQ Monitor
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>`
}

async function sendAdminEmail(p: AdminNotifParams): Promise<boolean> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env

  if (!p.recipientEmail) {
    return false
  }

  if (!SMTP_PASS || SMTP_PASS.startsWith('GANTI')) {
    console.warn('[notification] SMTP_PASS belum dikonfigurasi, skip email.')
    return false
  }

  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST ?? 'smtp.gmail.com',
      port: Number(SMTP_PORT ?? 465),
      secure: true,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })

    await transporter.sendMail({
      from:    SMTP_FROM ?? `"AirQ Monitor" <${SMTP_USER ?? 'airqmonitoradm@gmail.com'}>`,
      to:      p.recipientEmail,
      subject: 'Notifikasi Status Perangkat',
      html:    buildEmailHtml(p),
    })
    return true
  } catch (err) {
    console.error('[notification] Gagal kirim email:', err)
    return false
  }
}

// Pengiriman notifikasi Telegram

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

async function sendAdminTelegram(p: AdminNotifParams): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN

  if (!token || token.startsWith('GANTI')) {
    console.warn('[notification] TELEGRAM_BOT_TOKEN belum dikonfigurasi, skip Telegram.')
    return false
  }

  if (!p.telegramChatId) return false

  const now = new Date().toLocaleString('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  })

  const emoji: Record<DeviceStatus, string> = {
    'Aktif':      '🟢',
    'Nonaktif':   '🔴',
    'Bermasalah': '🟡',
  }

  const text = [
    `${emoji[p.status] ?? '⚪'} Notifikasi Status Perangkat`,
    '',
    `<b>ID Perangkat:</b> ${escapeHtml(p.deviceId)}`,
    `<b>Perangkat:</b> ${escapeHtml(p.deviceName)}`,
    `<b>Status:</b> ${escapeHtml(p.status)}`,
    `<b>Waktu:</b> ${escapeHtml(now)} WIB`,
    `<b>Keterangan:</b>`,
    escapeHtml(p.message),
  ].join('\n')

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id:    p.telegramChatId,
          text,
          parse_mode: 'HTML',
        }),
      }
    )
    return res.ok
  } catch (err) {
    console.error('[notification] Gagal kirim Telegram:', err)
    return false
  }
}

// Fungsi utama pengiriman notifikasi admin

/**
 * Kirim notifikasi admin via email + Telegram dan catat ke notification_logs.
 * Log in-app segera disimpan agar Realtime pop-up di admin langsung muncul,
 * serta pengiriman email dan Telegram ditunggu hingga tuntas agar tidak terhenti oleh lifecycle serverless.
 */
export async function sendAdminNotification(p: AdminNotifParams): Promise<void> {
  const nowTs = Date.now()
  const lastAlert = lastAdminAlertRecord.get(p.deviceId)

  // Cegah notifikasi duplikat dalam 30 detik
  if (lastAlert && lastAlert.status === p.status && (nowTs - lastAlert.timestamp) < 30_000) {
    return
  }

  // Cegah notifikasi bertolak belakang dalam rentang 3 detik
  if (lastAlert && (nowTs - lastAlert.timestamp) < 3_000) {
    return
  }

  lastAdminAlertRecord.set(p.deviceId, { status: p.status, timestamp: nowTs })

  // 1. Simpan log notifikasi in-app terlebih dahulu (memicu pop-up Realtime di panel admin)
  await insertNotificationLog({
    device_id:        p.deviceId,
    channel:          'email',
    status_triggered: p.status,
    message:          p.message,
    is_success:       true,
  }).catch(err => {
    console.error('[notification] Gagal insert log in-app:', err)
  })

  // 2. Kirim email dan Telegram secara paralel dan tunggu hingga tuntas
  try {
    const tasks: Promise<unknown>[] = []

    if (p.recipientEmail) {
      tasks.push(
        sendAdminEmail(p).catch(err => {
          console.error('[notification] Gagal kirim email:', err)
          return false
        })
      )
    }

    if (p.telegramChatId) {
      tasks.push(
        sendAdminTelegram(p).then(async (telegramSuccess) => {
          await insertNotificationLog({
            device_id:        p.deviceId,
            channel:          'telegram',
            status_triggered: p.status,
            message:          p.message,
            is_success:       telegramSuccess,
          }).catch(err => console.error('[notification] Gagal log telegram:', err))
        }).catch(err => {
          console.error('[notification] Gagal kirim Telegram:', err)
        })
      )
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks)
    }
  } catch (err) {
    console.error('[notification] Delivery error:', err)
  }
}
