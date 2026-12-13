import { supabase } from '../../lib/supabase'
import { mapRatingError } from './errors'
import type { Rating } from './types'

interface RatingRow {
  id: string
  business_id: string
  rating: number
  comment: string
  created_at: string
}

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

function mapRatingRow(row: RatingRow): Rating {
  return {
    id: row.id,
    businessId: row.business_id,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
  }
}

export async function listRatings(businessId: string): Promise<Rating[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('ratings')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw mapRatingError(error)
  return (data ?? []).map((row) => mapRatingRow(row as RatingRow))
}

export async function deleteRating(id: string): Promise<void> {
  const client = requireClient()
  const { error } = await client.rpc('delete_rating', { p_rating_id: id })
  if (error) throw mapRatingError(error)
}
