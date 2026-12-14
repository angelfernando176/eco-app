import { DEFAULT_PLAN_LIMITS, type PlanLimits } from './limits'

export interface GetPlanLimitsParams {
  isAdmin: boolean
  hasActiveSubscription: boolean
}

/** Resolves the effective plan limits for a user (admin > suscripción activa > sin suscripción), reading
 * from the `plan_limits` table fetched by useProfile/AppShell. Falls back to the hardcoded defaults if the
 * plan key isn't present there yet (e.g. a brand-new plan not seeded, or the fetch failed). */
export function getPlanLimits(
  { isAdmin, hasActiveSubscription }: GetPlanLimitsParams,
  limitsByPlan: Record<string, PlanLimits> = DEFAULT_PLAN_LIMITS,
): PlanLimits {
  const planKey: 'admin' | 'subscribed' | 'free' = isAdmin ? 'admin' : hasActiveSubscription ? 'subscribed' : 'free'
  return limitsByPlan[planKey] ?? DEFAULT_PLAN_LIMITS[planKey]
}

/** `null` limit means unlimited. */
export function isUnderLimit(current: number, limit: number | null): boolean {
  if (limit === null) return true
  return current < limit
}
