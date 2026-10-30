import { createClient } from '@/lib/supabase/server'
import DevicesClient from '@/components/admin/DevicesClient'

export const revalidate = 0

export default async function AdminDevicesPage() {
  const supabase = await createClient()

  const [{ data: devices }, { data: locations }] = await Promise.all([
    supabase.from('devices').select('*, locations(*)').order('created_at', { ascending: false }),
    supabase.from('locations').select('*').order('name'),
  ])

  return <DevicesClient initialDevices={devices || []} initialLocations={locations || []} />
}
