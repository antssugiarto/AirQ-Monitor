import { createAdminClient } from '@/lib/supabase/admin'
import { RealtimeSensorPayload } from '@/types'

export type { RealtimeSensorPayload }

// Kirim event broadcast realtime ke channel WebSocket 'dashboard:realtime'
export async function broadcastSensorUpdate(payload: RealtimeSensorPayload): Promise<void> {
  return new Promise((resolve) => {
    try {
      const supabase = createAdminClient()
      const channel = supabase.channel('dashboard:realtime')

      const timeout = setTimeout(() => {
        supabase.removeChannel(channel)
        resolve()
      }, 1500)

      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await channel.send({
              type: 'broadcast',
              event: 'sensor_update',
              payload,
            })
          } catch (err) {
            console.error('[realtime] Broadcast send error:', err)
          } finally {
            clearTimeout(timeout)
            setTimeout(() => {
              supabase.removeChannel(channel)
              resolve()
            }, 50)
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timeout)
          supabase.removeChannel(channel)
          resolve()
        }
      })
    } catch (err) {
      console.error('[realtime] broadcastSensorUpdate failed:', err)
      resolve()
    }
  })
}
