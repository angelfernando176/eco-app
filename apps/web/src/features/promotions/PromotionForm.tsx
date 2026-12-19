import { useEffect, useState, type FormEvent } from 'react'
import type { Product } from '../catalog/types'
import { Button, Field, FileInput, InfoTooltip, Modal } from '../../ui'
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
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageEnlarged, setImageEnlarged] = useState(false)

  const [productError, setProductError] = useState<string | null>(null)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [descriptionError, setDescriptionError] = useState<string | null>(null)

  // Local preview of the picked file before it's uploaded (createObjectURL), revoked on change/unmount.
  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(imageFile)
    setImagePreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [imageFile])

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
    const imageValidation = imageFile ? null : 'Subí una imagen para la promoción.'

    setProductError(productValidation)
    setRangeError(rangeValidation)
    setDescriptionError(descriptionValidation)
    setImageError(imageValidation)

    if (productValidation || rangeValidation || descriptionValidation || imageValidation) return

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

      <div className="date-range-boxes">
        <div className="date-range-box">
          <span className="date-range-box__title">Inicio</span>
          <div className="cluster">
            <Field label="Fecha" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <Field label="Hora" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          </div>
        </div>
        <div className="date-range-box">
          <span className="date-range-box__title">Fin</span>
          <div className="cluster">
            <Field label="Fecha" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            <Field label="Hora" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
          </div>
        </div>
      </div>
      {rangeError && <span className="field__error">{rangeError}</span>}

      <Field
        as="textarea"
        label="Descripción (palabras clave)"
        labelExtra={<InfoTooltip label="Cómo escribir la descripción" lines={DESCRIPTION_HINT_LINES} />}
        value={description}
        onChange={(e) => setDescription(e.target.value.slice(0, PROMOTION_FIELD_LIMITS.description.max))}
        error={descriptionError ?? undefined}
        maxLength={PROMOTION_FIELD_LIMITS.description.max}
        showCounter
        rows={3}
      />

      <div className="media-preview">
        <FileInput
          label={imageFile ? `Imagen: ${imageFile.name}` : 'Imagen de la promoción'}
          accept="image/webp,image/jpeg,image/png,image/avif"
          hint="WebP, JPEG, PNG o AVIF."
          error={imageError ?? undefined}
          onFileSelected={handleFileSelected}
        />
        {imagePreviewUrl ? (
          <button type="button" className="media-preview__thumb-button" onClick={() => setImageEnlarged(true)}>
            <img className="media-preview__image" src={imagePreviewUrl} alt="Vista previa de la promoción" />
          </button>
        ) : (
          <span className="media-preview__placeholder">Vista previa</span>
        )}
      </div>

      <Modal open={imageEnlarged} title="Imagen de la promoción" onClose={() => setImageEnlarged(false)}>
        {imagePreviewUrl && <img className="media-preview__enlarged" src={imagePreviewUrl} alt="Vista previa de la promoción ampliada" />}
      </Modal>

      {error && <span className="field__error">{error}</span>}

      <Button type="submit" disabled={busy || products.length === 0}>
        {busy ? 'Creando…' : 'Crear promoción'}
      </Button>
    </form>
  )
}
