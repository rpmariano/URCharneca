import React from 'react'
import { Phone } from 'lucide-react'
import { telHref } from '../utils/teamDirectory'

/** Ligar a uma pessoa da equipa. No telemóvel só o ícone: o número tirava espaço ao nome e aparece ao tocar. */
export const CallButton: React.FC<{ name: string; phone: string }> = ({ name, phone }) => (
  <a
    href={telHref(phone)}
    className="min-h-11 min-w-11 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 border-2 border-[var(--text-1)] t-small t-strong text-[var(--text-1)] whitespace-nowrap pressable"
    aria-label={`Ligar a ${name}, ${phone}`}
  >
    <Phone className="w-5 h-5 sm:w-4 sm:h-4" aria-hidden="true" />
    <span className="t-num hidden sm:inline">{phone}</span>
  </a>
)
