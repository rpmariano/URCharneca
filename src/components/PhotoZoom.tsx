import React, { useState } from 'react'
import { Avatar, SheetHeader } from './ui'
import { Sheet } from './Sheet'

/**
 * Avatar que abre a foto em grande ao tocar. Sem foto, é só o avatar (nada para ampliar).
 * Fica fora do botão da linha: um botão dentro de outro não é válido nem acessível.
 */
export const PhotoZoom: React.FC<{
  name: string
  photo?: string
  gender?: 'M' | 'F'
  child?: boolean
  size?: number
}> = ({ name, photo, gender, child, size }) => {
  const [open, setOpen] = useState(false)
  if (!photo) return <Avatar name={name} photo={photo} gender={gender} child={child} size={size} />
  return (
    <>
      <button
        type="button"
        className="shrink-0 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--run)]"
        aria-label={`Ver a foto de ${name} em grande`}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
      >
        <Avatar name={name} photo={photo} gender={gender} child={child} size={size} />
      </button>
      {open && <PhotoSheet name={name} photo={photo} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Foto em grande numa folha ao centro, com o nome (e uma linha opcional por baixo). */
export const PhotoSheet: React.FC<{ name: string; photo: string; caption?: string; alt?: string; ariaLabel?: string; onClose: () => void }> = ({
  name,
  photo,
  caption,
  alt,
  ariaLabel,
  onClose,
}) => (
  <Sheet variant="center" onClose={onClose} ariaLabel={ariaLabel ?? `Foto de ${name}`} panelClassName="!max-w-[560px] flex flex-col overflow-hidden">
    <SheetHeader title={name} onClose={onClose} />
    <div className="bg-black flex items-center justify-center">
      <img src={photo} alt={alt ?? `Foto de ${name}`} className="block w-full h-auto max-h-[75vh] object-contain" />
    </div>
    {caption && <p className="px-5 py-3 t-small text-[var(--text-2)]">{caption}</p>}
  </Sheet>
)
