import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import type { User } from '@eco/shared'
import { supabase } from '../../lib/supabase'
import { fetchPlanLimitsByPlan } from '../plan/api'
import { DEFAULT_PLAN_LIMITS, type PlanLimits } from '../plan/limits'

export interface UseProfileResult {
  profile: User | null
  isAdmin: boolean
  hasActiveSubscription: boolean
  planLimitsByPlan: Record<string, PlanLimits>
  loading: boolean
  error: string | null
  reload: () => void
}

interface UserRow {
  id: string
  first_name: string
  last_name: string
  age_range: string
  gender: 1 | 2 | 3 | null
  email: string
  type: 1 | 2
  status: 'active' | 'inactive'
  created_at: string
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    ageRange: row.age_range,
    gender: row.gender,
    email: row.email,
    type: row.type,
    status: row.status,
    createdAt: row.created_at,
  }
}

/**
 * Resolves the signed-in profile (`eco.users` row), admin claim
 * (`app_metadata.role === 'admin'`) and active subscription for the given session.
 */
export function useProfile(session: Session | null): UseProfileResult {
  const [profile, setProfile] = useState<User | null>(null)
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false)
  const [planLimitsByPlan, setPlanLimitsByPlan] = useState<Record<string, PlanLimits>>(DEFAULT_PLAN_LIMITS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const isAdmin = session?.user.app_metadata?.role === 'admin'

  useEffect(() => {
    if (!session || !supabase) {
      setProfile(null)
      setHasActiveSubscription(false)
      setLoading(false)
      setError(null)
      return
    }

    const client = supabase
    let cancelled = false
    setLoading(true)
    setError(null)

    async function load() {
      try {
        const [{ data: userRow, error: userError }, limitsByPlan] = await Promise.all([
          client
            .from('users')
            .select('id, first_name, last_name, age_range, gender, email, type, status, created_at')
            .eq('auth_user_id', session!.user.id)
            .maybeSingle(),
          fetchPlanLimitsByPlan().catch(() => DEFAULT_PLAN_LIMITS),
        ])
        if (userError) throw userError
        if (cancelled) return
        setPlanLimitsByPlan(limitsByPlan)

        const mapped = userRow ? mapUserRow(userRow as UserRow) : null
        setProfile(mapped)

        if (!mapped) {
          setHasActiveSubscription(false)
          return
        }

        const { data, error: subError } = await client.rpc('has_active_subscription')
        if (subError) throw subError
        if (cancelled) return
        setHasActiveSubscription(Boolean(data))
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar el perfil.')
          setProfile(null)
          setHasActiveSubscription(false)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
    // Deliberately keyed on the user id, not the whole `session` object: Supabase
    // reissues a new session object (same user) on every tab-focus/visibility token
    // refresh, and reloading here would unmount/remount every open form, discarding
    // unsaved edits for no reason — the profile row itself never depends on the token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  return { profile, isAdmin, hasActiveSubscription, planLimitsByPlan, loading, error, reload }
}
