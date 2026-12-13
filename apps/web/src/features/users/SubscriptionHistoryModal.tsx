import { useEffect, useMemo, useState, type SVGProps } from 'react'
import { Alert, DataTable, FolderIcon, IconButton, Modal, Pagination, type DataTableColumn } from '../../ui'
import { getSubscriptionEvidenceUrl, listSubscriptionHistory } from './api'
import type { SubscriptionHistoryEntry } from './types'

interface SubscriptionHistoryModalProps {
  open: boolean
  userId: string
  onClose: () => void
}

const PAGE_SIZE = 15

function formatDatePart(value: string): string {
  return new Date(value).toLocaleDateString('es-EC', { dateStyle: 'medium' })
}

function formatTimePart(value: string): string {
  return new Date(value).toLocaleTimeString('es-EC', { timeStyle: 'short' })
}

/** Date and time of a "Desde"/"Hasta" cell on two lines, per S12. */
function DateTimeCell({ value }: { value: string | null }) {
  if (!value) return <span className="field__hint">—</span>
  return (
    <>
      <div>{formatDatePart(value)}</div>
      <div className="field__hint">{formatTimePart(value)}</div>
    </>
  )
}

/** Breaks `text` onto a new line every `chunkSize` characters, per S12. */
function wrapEveryNChars(text: string, chunkSize = 100): string[] {
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(i, i + chunkSize))
  }
  return chunks.length > 0 ? chunks : ['']
}

function JustificationCell({ text }: { text: string }) {
  const chunks = wrapEveryNChars(text)
  return (
    <>
      {chunks.map((chunk, index) => (
        <span key={index}>
          {chunk}
          {index < chunks.length - 1 && <br />}
        </span>
      ))}
    </>
  )
}

/** Document icon for the "solicitud" row's "ver archivo" action: visually distinct from the
 * folder icon used for activation/deactivation evidence. */
function DocumentIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6" />
      <path d="M9 17h6" />
    </svg>
  )
}

const ACTION_LABELS: Record<SubscriptionHistoryEntry['action'], string> = {
  activation: 'Activación',
  deactivation: 'Desactivación',
  solicitud: 'Solicitud',
}

interface HistoryRow {
  entry: SubscriptionHistoryEntry
  until: string | null
}

/** Pairs each entry (oldest first) with the period it covers: "Desde" is its own date, "Hasta"
 * is the next entry's date, or empty for the most recent (still-current) entry. */
function withPeriods(entriesNewestFirst: SubscriptionHistoryEntry[]): HistoryRow[] {
  const oldestFirst = [...entriesNewestFirst].reverse()
  return oldestFirst.map((entry, index) => ({
    entry,
    until: oldestFirst[index + 1]?.createdAt ?? null,
  }))
}

type SortField = 'action' | 'createdAt' | 'until' | 'justification'
type SortDirection = 'asc' | 'desc'

function compareRows(a: HistoryRow, b: HistoryRow, field: SortField): number {
  switch (field) {
    case 'action':
      return ACTION_LABELS[a.entry.action].localeCompare(ACTION_LABELS[b.entry.action])
    case 'createdAt':
      return a.entry.createdAt.localeCompare(b.entry.createdAt)
    case 'until':
      return (a.until ?? '').localeCompare(b.until ?? '')
    case 'justification':
      return a.entry.justification.localeCompare(b.entry.justification)
  }
}

export default function SubscriptionHistoryModal({ open, userId, onClose }: SubscriptionHistoryModalProps) {
  const [entries, setEntries] = useState<SubscriptionHistoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('createdAt')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [page, setPage] = useState(0)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    listSubscriptionHistory(userId)
      .then((loaded) => {
        if (!cancelled) {
          setEntries(loaded)
          setPage(0)
        }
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

  function handleSortChange(key: string) {
    if (key === sortField) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(key as SortField)
      setSortDirection('asc')
    }
    setPage(0)
  }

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

  const sortedRows = useMemo(() => {
    const direction = sortDirection === 'asc' ? 1 : -1
    return withPeriods(entries).sort((a, b) => direction * compareRows(a, b, sortField))
  }, [entries, sortField, sortDirection])

  const pageRows = sortedRows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)

  const columns: DataTableColumn<HistoryRow>[] = [
    {
      key: 'action',
      header: 'Acción',
      sortable: true,
      render: ({ entry }) =>
        entry.action === 'solicitud' ? (
          <strong className="subscription-history__solicitud-label">{ACTION_LABELS[entry.action]}</strong>
        ) : (
          ACTION_LABELS[entry.action]
        ),
    },
    { key: 'createdAt', header: 'Desde', sortable: true, render: ({ entry }) => <DateTimeCell value={entry.createdAt} /> },
    { key: 'until', header: 'Hasta', sortable: true, render: ({ until }) => <DateTimeCell value={until} /> },
    {
      key: 'justification',
      header: 'Justificación',
      sortable: true,
      render: ({ entry }) =>
        entry.action === 'solicitud' ? (
          <span className="subscription-history__solicitud-label">
            <JustificationCell text={entry.justification} />
          </span>
        ) : (
          <JustificationCell text={entry.justification} />
        ),
    },
    {
      key: 'file',
      header: 'Ver archivo',
      render: ({ entry }) =>
        entry.filePath ? (
          <IconButton
            icon={entry.action === 'solicitud' ? <DocumentIcon /> : <FolderIcon />}
            label="Ver archivo"
            disabled={openingId === entry.id}
            onClick={() => handleViewFile(entry)}
          />
        ) : (
          <span className="field__hint">—</span>
        ),
    },
  ]

  return (
    <Modal open={open} title="Historial de suscripción" onClose={onClose}>
      <style>{`.modal:has(.subscription-history) { max-width: 64rem; } .subscription-history__solicitud-label { color: var(--color-brand-700); font-weight: var(--font-weight-semibold); }`}</style>
      <div className="subscription-history">
        {loading && <p className="field__hint">Cargando…</p>}
        {!loading && loadError && <Alert tone="error">{loadError}</Alert>}
        {!loading && !loadError && entries.length === 0 && <p className="field__hint">Todavía no hay movimientos de suscripción.</p>}

        {!loading && !loadError && entries.length > 0 && (
          <>
            <DataTable
              columns={columns}
              rows={pageRows}
              rowKey={(row) => row.entry.id}
              emptyMessage="Todavía no hay movimientos de suscripción."
              sortKey={sortField}
              sortDirection={sortDirection}
              onSortChange={handleSortChange}
            />
            {sortedRows.length > PAGE_SIZE && (
              <Pagination page={page} pageSize={PAGE_SIZE} total={sortedRows.length} onChange={setPage} />
            )}
          </>
        )}
      </div>

      {openError && <Alert tone="error">{openError}</Alert>}
    </Modal>
  )
}
