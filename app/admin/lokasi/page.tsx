import { createClient } from '@/lib/supabase/server'
import LocationsClient from '@/components/admin/LocationsClient'

export const revalidate = 0

export default async function AdminLocationPage() {
  const supabase = await createClient()

  const { data: locations } = await supabase
    .from('locations')
    .select('*')
    .order('name')

  return <LocationsClient initialLocations={locations || []} />
}
