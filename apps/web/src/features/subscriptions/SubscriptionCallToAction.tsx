import { useState } from 'react'
import { Button } from '../../ui'
import SubscriptionPopup from './SubscriptionPopup'
import SubscriptionReviewPopup from './SubscriptionReviewPopup'

interface SubscriptionCallToActionProps {
  hasActiveSubscription: boolean
}

/** "Activar suscripción" (no subscription) or "Revisar suscripción" (already subscribed) link + its popup. */
export default function SubscriptionCallToAction({ hasActiveSubscription }: SubscriptionCallToActionProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button type="button" variant="link" onClick={() => setOpen(true)}>
        {hasActiveSubscription ? 'Revisar suscripción' : 'Activar suscripción'}
      </Button>
      {hasActiveSubscription ? (
        <SubscriptionReviewPopup open={open} onClose={() => setOpen(false)} />
      ) : (
        <SubscriptionPopup open={open} onClose={() => setOpen(false)} />
      )}
    </>
  )
}
