import React from 'react'
import type { CroquiStart } from '../utils/croquiSchedule'
import { startForEscalao, suggestDistance } from '../utils/escalaoStart'
import { isDistanceTbd } from '../utils/display'
import { formatMeters } from '../utils/croquiSchedule'
import { Field, inputClass } from './ui'

/**
 * Escolha da distância na inscrição. Sem certeza do escalão começa por escolher (nunca a primeira da lista);
 * com croqui, diz a partida do escalão. Com uma só distância não há escolha: mostra-se qual é.
 */
export const DistanceField: React.FC<{
  options: readonly string[]
  value: string
  onChange: (v: string) => void
  starts?: readonly CroquiStart[] | null
  escalao?: string
  gender?: 'M' | 'F'
}> = ({ options, value, onChange, starts, escalao, gender }) => {
  if (options.length === 0) return null
  if (options.length === 1 && suggestDistance(options, starts, escalao ?? '', gender)) {
    return (
      <div className="space-y-1">
        <div className="t-small t-strong text-[var(--text-1)]">Distância</div>
        <div className="t-body text-[var(--text-1)]">{isDistanceTbd([options[0]]) ? 'Por confirmar' : options[0]}</div>
      </div>
    )
  }
  const own = escalao ? startForEscalao(starts, escalao, gender) : undefined
  return (
    <Field
      label="Distância"
      hint={own ? `No horário oficial, ${escalao} corre ${formatMeters(own.meters)} às ${own.time}.` : !value ? 'Escolhe a distância para continuar.' : undefined}
    >
      <select className={inputClass} required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          Escolher…
        </option>
        {options.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </Field>
  )
}
