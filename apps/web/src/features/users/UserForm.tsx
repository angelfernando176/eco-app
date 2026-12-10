import { useState, type FormEvent } from 'react'
import type { Subscription, User } from '@eco/shared'
import { Alert, Button, ConfirmDialog, Field, FileInput, InfoTooltip } from '../../ui'
import { AGE_RANGES } from './ageRanges'
import { notifySubscriptionActivated, setSubscriptionStatus, updateUser } from './api'
import { GENDERS } from './genders'
import {
  SUBSCRIPTION_EVIDENCE_ACCEPT,
  SUBSCRIPTION_EVIDENCE_TOOLTIP,
  SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH,
  USER_FIELD_LIMITS,
} from './limits'
import {
  validateSubscriptionStatusChange,
  validateUserInput,
  type SubscriptionStatusChangeFieldErrors,
  type UserFieldErrors,
} from './rules'
import SubscriptionHistoryModal from './SubscriptionHistoryModal'
import type { UserInput } from './types'

function formatActivatedAt(activatedAt: string): string {
  return new Date(activatedAt).toLocaleDateString('es-EC', { year: 'numeric', month: 'long', day: 'numeric' })
}

function toFormState(user: User): UserInput {
  return { firstName: user.firstName, lastName: user.lastName, ageRange: user.ageRange, gender: user.gender ?? GENDERS[0]!.value }
}

interface UserFormProps {
  user: User
  subscription: Subscription | null
  onUpdated: (user: User) => void
  onSubscriptionChanged: (subscription: Subscription) => void
}

export default function UserForm({ user, subscription, onUpdated, onSubscriptionChanged }: UserFormProps) {
  const [form, setForm] = useState<UserInput>(() => toFormState(user))
  const [fieldErrors, setFieldErrors] = useState<UserFieldErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)

  const isSubscriptionActive = subscription?.status === 'active'
  const subscriptionAction = isSubscriptionActive ? 'deactivation' : 'activation'

  const [justification, setJustification] = useState('')
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [statusFieldErrors, setStatusFieldErrors] = useState<SubscriptionStatusChangeFieldErrors>({})
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

  function setField<K extends keyof UserInput>(key: K, value: UserInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitError(null)
    setSubmitSuccess(null)

    const errors = validateUserInput(form)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      const updated = await updateUser(user.id, form)
      setSubmitSuccess('Usuario actualizado correctamente.')
      onUpdated(updated)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo guardar el usuario.')
    } finally {
      setSubmitting(false)
    }
  }

  function handleRequestStatusChange() {
    const errors = validateSubscriptionStatusChange({ action: subscriptionAction, justification, file: evidenceFile })
    setStatusFieldErrors(errors)
    if (Object.keys(errors).length > 0) return
    setStatusError(null)
    setStatusConfirmOpen(true)
  }

  async function handleConfirmStatusChange() {
    setStatusBusy(true)
    setStatusError(null)
    try {
      const updated = await setSubscriptionStatus(user.id, {
        action: subscriptionAction,
        justification: justification.trim(),
        file: evidenceFile,
      })
      onSubscriptionChanged(updated)
      setJustification('')
      setEvidenceFile(null)
      setStatusConfirmOpen(false)

      if (subscriptionAction === 'activation') {
        const notifyResult = await notifySubscriptionActivated(user.id)
        setStatusSuccess(
          notifyResult.sent
            ? `Suscripción activada. Se envió un correo de aviso a ${user.email}.`
            : `Suscripción activada, pero no se pudo enviar el correo de aviso: ${notifyResult.error ?? 'error desconocido'}.`
        )
      } else {
        setStatusSuccess('Suscripción desactivada.')
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'No se pudo actualizar la suscripción.')
    } finally {
      setStatusBusy(false)
    }
  }

  return (
    <div className="stack">
      <form className="stack user-form" onSubmit={handleSubmit}>
        <section className="form-section">
          <h3 className="form-section__title">Datos del usuario</h3>
          <div className="form-grid">
            <Field
              label="Nombre"
              value={form.firstName}
              onChange={(e) => setField('firstName', e.target.value)}
              error={fieldErrors.firstName}
              maxLength={USER_FIELD_LIMITS.firstName.max}
              required
            />
            <Field
              label="Apellido"
              value={form.lastName}
              onChange={(e) => setField('lastName', e.target.value)}
              error={fieldErrors.lastName}
              maxLength={USER_FIELD_LIMITS.lastName.max}
              required
            />
            <Field as="select" label="Rango de edad" value={form.ageRange} onChange={(e) => setField('ageRange', e.target.value)}>
              {AGE_RANGES.map((range) => (
                <option key={range} value={range}>
                  {range}
                </option>
              ))}
            </Field>
            <Field
              as="select"
              label="Género"
              value={form.gender}
              onChange={(e) => setField('gender', Number(e.target.value) as UserInput['gender'])}
            >
              {GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </Field>
            <Field
              label="Correo electrónico"
              value={user.email}
              readOnly
              disabled
              hint="El correo no se puede editar desde esta pantalla: es la identidad de acceso del usuario."
            />
            <Field
              label="Tipo"
              value={user.type === 1 ? 'Web/escritorio' : 'Móvil'}
              readOnly
              disabled
              hint="El tipo se asigna al registrarse y no se puede editar desde esta pantalla."
            />
          </div>
        </section>

        {submitError && <Alert tone="error">{submitError}</Alert>}
        {submitSuccess && <Alert tone="success">{submitSuccess}</Alert>}

        <Button type="submit" loading={submitting}>
          {submitting ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </form>

      <section className="form-section">
        <h3 className="form-section__title">Suscripción</h3>
        {isSubscriptionActive && subscription?.activatedAt ? (
          <p className="field__hint">Activa desde el {formatActivatedAt(subscription.activatedAt)}.</p>
        ) : (
          <p className="field__hint">Sin suscripción activa.</p>
        )}

        <div className="subscription-action-row">
          <Field
            as="textarea"
            label="Justificación"
            hint="Breve redacción que justifique la activación o desactivación de la suscripción."
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            error={statusFieldErrors.justification}
            maxLength={SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH}
            required
            className="field--full-width"
          />
          <div className="subscription-action-row__file">
            <div className="field-label-row">
              <span className="field-label-row__text">Archivo de justificación</span>
              <InfoTooltip label="Restricciones del archivo de justificación" lines={SUBSCRIPTION_EVIDENCE_TOOLTIP} />
            </div>
            <FileInput
              label={evidenceFile ? evidenceFile.name : 'Elegir archivo'}
              accept={SUBSCRIPTION_EVIDENCE_ACCEPT}
              hint={
                subscriptionAction === 'activation'
                  ? 'Obligatorio para activar la suscripción.'
                  : 'Opcional para desactivar la suscripción.'
              }
              error={statusFieldErrors.file}
              onFileSelected={setEvidenceFile}
            />
          </div>
        </div>

        <div className="cluster">
          <Button type="button" onClick={handleRequestStatusChange}>
            {subscriptionAction === 'activation' ? 'Activar suscripción' : 'Desactivar suscripción'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setHistoryOpen(true)}>
            Ver historial de suscripción
          </Button>
        </div>

        {statusError && <Alert tone="error">{statusError}</Alert>}
        {statusSuccess && <Alert tone="success">{statusSuccess}</Alert>}
      </section>

      <ConfirmDialog
        open={statusConfirmOpen}
        title={subscriptionAction === 'activation' ? 'Activar suscripción' : 'Desactivar suscripción'}
        message={
          subscriptionAction === 'activation'
            ? 'Se activará la suscripción del usuario, se registrará la fecha de activación y quedará guardada en el historial junto con la justificación y el archivo adjuntos.'
            : 'Se desactivará la suscripción del usuario y quedará guardada en el historial junto con la justificación (y el archivo, si se adjuntó uno).'
        }
        confirmLabel={subscriptionAction === 'activation' ? 'Activar' : 'Desactivar'}
        busy={statusBusy}
        onConfirm={handleConfirmStatusChange}
        onCancel={() => {
          setStatusConfirmOpen(false)
          setStatusError(null)
        }}
      />

      <SubscriptionHistoryModal open={historyOpen} userId={user.id} onClose={() => setHistoryOpen(false)} />
    </div>
  )
}
