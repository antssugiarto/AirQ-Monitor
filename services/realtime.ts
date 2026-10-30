import { createAdminClient } from '@/lib/supabase/admin'
import { RealtimeSensorPayload } from '@/types'

export type { RealtimeSensorPayload }

// Kirim event broadcast realtime ke channel WebSocket 'dashboard:realtime'
export async function broadcastSensorUpdate(payload: RealtimeSensorPayload): Promise<void> {
  try {
    const supabase = createAdminClient()
    const channel = supabase.channel('dashboard:realtime')

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        channel
          .send({
            type: 'broadcast',
            event: 'sensor_update',
            payload,
          })
          .catch((err) => {
            console.error('[realtime] Broadcast send error:', err)
          })
          .finally(() => {
            setTimeout(() => {
              supabase.removeChannel(channel)
            }, 1200)
          })
      }
    })
  } catch (err) {
    console.error('[realtime] broadcastSensorUpdate failed:', err)
  }
}
