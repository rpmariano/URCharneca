import React from 'react'
import { MapPin } from 'lucide-react'
import { tidyText } from '../utils/display'
import { mapUrl } from '../utils/mapLink'

/** Local que abre no mapa; se ainda não há local certo, só o texto. */
export const PlaceLink: React.FC<{ place: string | null | undefined; className?: string }> = ({ place, className = '' }) => {
  const url = mapUrl(place)
  const text = tidyText(place)
  if (!url) return <>{text}</>
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`${text}: abrir no mapa`}
      className={`inline-flex items-center gap-1.5 min-h-11 -my-2 underline underline-offset-4 decoration-2 ${className}`}
    >
      {text}
      <MapPin className="w-[0.85em] h-[0.85em] shrink-0" aria-hidden="true" />
    </a>
  )
}
