import React from 'react'
import type { TeamNotice } from '../utils/changeNotice'
import { Toggle } from './ui'

/** Proposta de avisar a equipa ao mudar dia, hora ou local: mostra o texto que vai sair. Sem nada a avisar, não aparece. */
export const NotifyTeamToggle: React.FC<{ notice: TeamNotice | null; checked: boolean; onChange: (v: boolean) => void }> = ({
  notice,
  checked,
  onChange,
}) =>
  notice ? (
    <div className="border-2 border-[var(--text-1)] px-3.5 py-1.5" role="status">
      <Toggle checked={checked} onChange={onChange} label="Avisar a equipa" hint={notice.message} />
    </div>
  ) : null
