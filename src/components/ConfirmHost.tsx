import React, { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Button, Toggle } from './ui'

/** Pedido de confirmação: o que vai acontecer, a quem, e o que muda depois. */
export interface ConfirmOptions {
  title: string
  /** Linhas curtas com a consequência ("O lugar na carrinha fica livre.") */
  details?: string[]
  confirmLabel: string
  cancelLabel?: string
  /** `danger` para apagar ou cancelar; `primary` para ações que só alteram */
  tone?: 'danger' | 'primary'
  /** Escolha extra antes de confirmar (ligada por omissão), ex.: "Avisar a equipa" */
  option?: { label: string; hint?: string }
}

export interface ConfirmResult {
  ok: boolean
  /** Estado da escolha extra; sempre `false` se não se confirmou ou se não havia escolha */
  option: boolean
}

type Pending = ConfirmOptions & { resolve: (r: ConfirmResult) => void }
let push: ((p: Pending) => void) | null = null

/**
 * Pede confirmação numa folha da app (em vez da janela do browser). Resolve `true` só se a pessoa confirmar.
 * Sem o anfitrião montado (testes), cai para `window.confirm`.
 */
export const confirmAction = (opts: Omit<ConfirmOptions, 'option'>): Promise<boolean> => confirmWithOption(opts).then((r) => r.ok)

/** Como `confirmAction`, com uma escolha extra na mesma folha. */
export function confirmWithOption(opts: ConfirmOptions): Promise<ConfirmResult> {
  if (!push) return Promise.resolve({ ok: window.confirm([opts.title, ...(opts.details ?? [])].join('\n')), option: false })
  return new Promise((resolve) => push!({ ...opts, resolve }))
}

/** Montado uma vez na raiz da app. */
export const ConfirmHost: React.FC = () => {
  const [current, setCurrent] = useState<Pending | null>(null)
  const [optionOn, setOptionOn] = useState(true)
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    push = (p) => {
      setOptionOn(true)
      setCurrent(p)
    }
    return () => {
      push = null
    }
  }, [])
  useEffect(() => {
    // O foco vai para "Voltar", não para a ação destrutiva: carregar em Enter por engano não apaga nada
    if (current) requestAnimationFrame(() => boxRef.current?.querySelector<HTMLButtonElement>('[data-confirm-cancel]')?.focus())
  }, [current])
  if (!current) return null
  const close = (ok: boolean) => {
    current.resolve({ ok, option: ok && Boolean(current.option) && optionOn })
    setCurrent(null)
  }
  return (
    <Sheet onClose={() => close(false)} variant="center" ariaLabel={current.title} panelClassName="!max-w-[460px]">
      <div ref={boxRef} className="px-5 pt-5 pb-5 space-y-4">
        <h2 className="t-heading text-[var(--text-1)] text-balance">{current.title}</h2>
        {current.details && current.details.length > 0 && (
          <ul className="rule-top pt-3 space-y-1.5 m-0 p-0 list-none">
            {current.details.map((d) => (
              <li key={d} className="t-body text-[var(--text-1)]">
                {d}
              </li>
            ))}
          </ul>
        )}
        {current.option && <Toggle checked={optionOn} onChange={setOptionOn} label={current.option.label} hint={current.option.hint} />}
        <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
          <Button variant="secondary" data-confirm-cancel onClick={() => close(false)}>
            {current.cancelLabel ?? 'Voltar'}
          </Button>
          <Button variant={current.tone === 'primary' ? 'primary' : 'danger'} onClick={() => close(true)}>
            {current.confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
