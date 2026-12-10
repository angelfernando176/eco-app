import { useEffect, useState } from 'react'
import type { SubscriptionHistoryEntry } from '@eco/shared'
import { Alert, FolderIcon, IconButton, Modal } from '../../ui'
import { getSubscriptionEvidenceUrl, listSubscriptionHistory } from './api'

interface SubscriptionHistoryModalProps {
  open: boolean
  userId: string
  onClose: () => void
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' })
}

const ACTION_LABELS: Record<SubscriptionHistoryEntry['action'], string> = {
  activation: 'Activación',
  deactivation: 'Desactivación',
}

/** Pairs each entry (oldest first) with the period it covers: "Desde" is its own date, "Hasta"
 * is the next entry's date, or empty for the most recent (still-current) entry. */
function withPeriods(entriesNewestFirst: SubscriptionHistoryEntry[]): Array<{ entry: SubscriptionHistoryEntry; until: string | null }> {
  const oldestFirst = [...entriesNewestFirst].reverse()
  return oldestFirst.map((entry, index) => ({
    entry,
    until: oldestFirst[index + 1]?.createdAt ?? null,
  }))
}

export default function SubscriptionHistoryModal({ open, userId, onClose }: SubscriptionHistoryModalProps) {
  const [entries, setEntries] = useState<SubscriptionHistoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    listSubscriptionHistory(userId)
      .then((loaded) => {
        if (!cancelled) setEntries(loaded)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el historial de suscripción.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, userId])

  async function handleViewFile(entry: SubscriptionHistoryEntry) {
    if (!entry.filePath) return
    setOpenError(null)
    setOpeningId(entry.id)
    try {
      const url = await getSubscriptionEvidenceUrl(entry.filePath)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'No se pudo abrir el archivo.')
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <Modal open={open} title="Historial de suscripción" onClose={onClose}>
      {loading && <p className="field__hint">Cargando…</p>}
      {!loading && loadError && <Alert tone="error">{loadError}</Alert>}
      {!loading && !loadError && entries.length === 0 && <p className="field__hint">Todavía no hay movimientos de suscripción.</p>}

      {!loading && !loadError && entries.length > 0 && (
        <div className="data-table">
          <table className="data-table__table">
            <thead>
              <tr>
                <th scope="col">Acción</th>
                <th scope="col">Desde</th>
                <th scope="col">Hasta</th>
                <th scope="col">Justificación</th>
                <th scope="col">Ver archivo</th>
              </tr>
            </thead>
            <tbody>
              {withPeriods(entries).map(({ entry, until }) => (
                <tr key={entry.id}>
                  <td>{ACTION_LABELS[entry.action]}</td>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{until ? formatDateTime(until) : ''}</td>
                  <td>{entry.justification}</td>
                  <td>
                    {entry.filePath ? (
                      <IconButton
                        icon={<FolderIcon />}
                        label="Ver archivo"
                        disabled={openingId === entry.id}
                        onClick={() => handleViewFile(entry)}
                      />
                    ) : (
                      <span className="field__hint">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openError && <Alert tone="error">{openError}</Alert>}
    </Modal>
  )
}
