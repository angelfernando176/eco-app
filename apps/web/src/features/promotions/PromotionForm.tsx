import { useState, type FormEvent } from 'react'
import type { Product } from '../catalog/types'
import { Button, Field, FileInput, InfoTooltip } from '../../ui'
import { validateMediaFile } from '../storage/mediaStorage'
import { validatePromotionDescription, validatePromotionRange, PROMOTION_FIELD_LIMITS } from './rules'
import type { PromotionInput } from './types'

const DESCRIPTION_HINT_LINES = [
  'Usá palabras clave concretas: tipo de producto, marca, variedad.',
  'Ejemplo: "2x1 zapatillas running talla 38-42" en vez de "oferta especial".',
  'Así los clientes te encuentran cuando buscan por esos términos.',
]

interface PromotionFormProps {
  products: Product[]
  busy: boolean
  error: string | null
  onSubmit: (input: PromotionInput, imageFile: File | null) => void
}

export default function PromotionForm({ products, busy, error, onSubmit }: PromotionFormProps) {
  const [productId, setProductId] = useState(products[0]?.id ?? '')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [description, setDescription] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)

  const [productError, setProductError] = useState<string | null>(null)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [descriptionError, setDescriptionError] = useState<string | null>(null)

  function handleFileSelected(file: File) {
    const validationError = validateMediaFile('promotions', file)
    setImageError(validationError)
    if (!validationError) setImageFile(file)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const productValidation = productId ? null : 'Elegí un producto.'
    const rangeValidation = validatePromotionRange(startDate, endDate, startTime, endTime)
    const descriptionValidation = validatePromotionDescription(description)

    setProductError(productValidation)
    setRangeError(rangeValidation)
    setDescriptionError(descriptionValidation)

    if (productValidation || rangeValidation || descriptionValidation) return

    onSubmit({ productId, startDate, endDate, startTime, endTime, description: description.trim() }, imageFile)
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <Field as="select" label="Producto" value={productId} onChange={(e) => setProductId(e.target.value)} error={productError ?? undefined} required>
        {products.map((product) => (
          <option key={product.id} value={product.id}>
            {product.name}
          </option>
        ))}
      </Field>

      <div className="cluster">
        <Field label="Fecha de inicio" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        <Field label="Fecha de fin" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
      </div>
      <div className="cluster">
        <Field label="Hora de inicio" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        <Field label="Hora de fin" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
      </div>
      {rangeError && <span className="field__error">{rangeError}</span>}

      <div className="stack stack--sm">
        <Field
          as="textarea"
          label="Descripción (palabras clave)"
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, PROMOTION_FIELD_LIMITS.description.max))}
          error={descriptionError ?? undefined}
          maxLength={PROMOTION_FIELD_LIMITS.description.max}
          showCounter
          rows={3}
        />
        <InfoTooltip label="Cómo escribir la descripción" lines={DESCRIPTION_HINT_LINES} />
      </div>

      <FileInput
        label={imageFile ? `Imagen: ${imageFile.name}` : 'Imagen de la promoción (opcional)'}
        accept="image/webp,image/jpeg,image/png,image/avif"
        hint="WebP, JPEG, PNG o AVIF."
        error={imageError ?? undefined}
        onFileSelected={handleFileSelected}
      />

      {error && <span className="field__error">{error}</span>}

      <Button type="submit" disabled={busy || products.length === 0}>
        {busy ? 'Creando…' : 'Crear promoción'}
      </Button>
    </form>
  )
}
