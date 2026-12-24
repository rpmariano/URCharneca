import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, Share2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useRetract } from '../layout/useScrollRetract'

/** Emblema do clube (quadrado, sem moldura). Decorativo: o título da barra diz onde estamos. */
export const HeaderEmblem: React.FC<{ size?: number }> = ({ size = 40 }) => (
  <img
    src={`${import.meta.env.BASE_URL}urc-emblema.webp`}
    alt=""
    width={size}
    height={size}
    className="hdr-emblem object-cover shrink-0 block"
    style={{ width: size, height: size }}
  />
)

/**
 * Separadores de uma página no bloco azul (Geral, Equipa, ...): texto com sublinhado dourado no ativo, encostados
 * ao fundo do bloco. Grupo com `aria-pressed` (como o `Segmented`). Se não couberem, deslizam na horizontal.
 */
export const HeaderSegmented = <T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
  label: string
}) => (
  <div role="group" aria-label={label} className="line-tabs">
    {options.map((o) => (
      <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className="line-tab">
        {o.label}
      </button>
    ))}
  </div>
)

/**
 * Botão quadrado para usar sobre o bloco azul (alvo de 44 px, foco branco), só com contorno, como o "Filtros":
 * um bloco de cor cheia parecia solto no topo.
 * `accent`: contorno e ícone em amarelo vivo, e maior, para as ações principais (calendário e criar), lado a lado.
 */
export const HeaderButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; accent?: boolean }> = ({
  label,
  accent = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => (
  <button
    type={type}
    aria-label={label}
    title={label}
    {...rest}
    className={`flex items-center justify-center shrink-0 pressable border-2 bg-transparent ${
      accent
        ? 'w-12 h-12 border-[#ffe014] text-[#ffe014] hover:bg-[#ffe014]/15 aria-expanded:bg-[#ffe014]/15'
        : 'w-11 h-11 border-[#ffffff] text-[#ffffff] hover:bg-[#ffffff]/15'
    } ${className}`}
  >
    {children}
  </button>
)

/** Estado do calendário quando a página o mostra ela própria (Explorar); sem isto, o botão leva ao Explorar. */
export type HeaderCalendar = { open: boolean; onToggle: () => void }

/**
 * Botão do calendário, sempre no topo de cada ecrã. Fora do Explorar abre o Explorar já com o calendário
 * (`/?calendario=1`); no Explorar abre e fecha o calendário da própria página.
 */
export const CalendarButton: React.FC<{ calendar?: HeaderCalendar }> = ({ calendar }) => {
  const navigate = useNavigate()
  const open = Boolean(calendar?.open)
  return (
    <HeaderButton
      accent
      label={open ? 'Fechar calendário' : 'Calendário'}
      aria-expanded={calendar ? open : undefined}
      onClick={() => (calendar ? calendar.onToggle() : navigate('/?calendario=1'))}
    >
      {open ? <X className="w-6 h-6" strokeWidth={2.25} aria-hidden="true" /> : <CalendarDays className="w-6 h-6" strokeWidth={2} aria-hidden="true" />}
    </HeaderButton>
  )
}

const BAR_STYLE: React.CSSProperties = {
  background: 'var(--hdr-bg)',
  color: 'var(--hdr-fg)',
  paddingTop: 'env(safe-area-inset-top, 0px)',
}

/**
 * Bloco azul fixo (sticky) no topo de cada ecrã: título em Archivo condensada, ações e o emblema à direita.
 * `children` fica também fixo, por baixo da barra (pesquisa, separadores), dentro do mesmo bloco azul.
 * `titleAs="p"` evita um segundo h1 quando o ecrã já tem o seu próprio título na página.
 */
export const AppHeader: React.FC<{
  title: string
  action?: React.ReactNode
  leading?: React.ReactNode
  titleAs?: 'h1' | 'p'
  className?: string
  children?: React.ReactNode
  /** Telemóvel: os `children` podem recolher para trás da barra (ver `retracted`). */
  collapsible?: boolean
  /** Com `collapsible`: recolhe os `children` (a altura do cabeçalho na página não muda, não há saltos). */
  retracted?: boolean
  /** Sem emblema à direita (barras com várias ações, onde o título precisa do espaço). */
  emblem?: boolean
  /** Botão do calendário: `false` esconde-o (o calendário já está sempre à vista); um estado liga-o à página. */
  calendar?: HeaderCalendar | false
}> = ({ title, action, leading, titleAs = 'h1', className = '', children, collapsible = false, retracted = false, emblem = true, calendar }) => {
  const Title = titleAs
  const tools = useRetract(collapsible && retracted)
  const ref = useRef<HTMLElement>(null)
  // Publica a altura do cabeçalho em --app-header-h (colunas laterais fixas usam-na para ficar por baixo dele)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement
    const ro = new ResizeObserver(() => root.style.setProperty('--app-header-h', `${Math.round(el.offsetHeight)}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--app-header-h')
    }
  }, [])
  return (
    // Em `collapsible` o <header> é transparente: o fundo azul fica só na barra, que tapa o que recolhe por trás
    <header
      ref={ref}
      className={`app-header on-blue sticky top-0 z-30 ${children ? 'app-header-tall' : ''} ${collapsible ? 'pointer-events-none' : ''} ${className}`}
      style={collapsible ? undefined : BAR_STYLE}
    >
      <div
        className={`flex items-center gap-3 px-5 min-h-16 py-2 ${collapsible ? 'relative z-10 pointer-events-auto' : ''}`}
        style={collapsible ? BAR_STYLE : undefined}
      >
        {leading}
        <Title className="flex-1 min-w-0 line-clamp-2 break-words font-display text-[28px] leading-[0.95] font-black [font-stretch:75%] text-[var(--hdr-fg)]">
          {title}
        </Title>
        {(action || calendar !== false) && (
          <div className="flex items-center gap-2 shrink-0">
            {action}
            {calendar !== false && <CalendarButton calendar={calendar || undefined} />}
          </div>
        )}
        {emblem && <HeaderEmblem />}
      </div>
      {collapsible ? (
        <div {...tools.props} className={`app-header-tools ${tools.hidden ? 'is-retracted' : ''}`}>
          {children}
        </div>
      ) : (
        children
      )}
    </header>
  )
}

/**
 * Barra fixa dos detalhes de prova/evento: "Voltar" à esquerda, partilhar e emblema à direita.
 * O título aparece na barra depois de o topo da página (`.detail-hero`) sair do ecrã; no telemóvel, "Voltar" fica então
 * só com a seta e o emblema sai, para o título se ler inteiro.
 * `overlay` mantém-se por compatibilidade (já não há capa por baixo).
 */
export const DetailBar: React.FC<{
  title: string
  onBack: () => void
  onShare: () => void
  overlay?: boolean
}> = ({ title, onBack, onShare }) => {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => {
      const el = document.querySelector<HTMLElement>('.detail-hero')
      const limit = el ? el.offsetTop + el.offsetHeight - 64 : 160
      setScrolled(window.scrollY > limit)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="app-header on-blue sticky top-0 z-30" style={BAR_STYLE}>
      <div className="flex items-center gap-3 pl-2 pr-5 min-h-16 py-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 min-w-11 pl-2 pr-3 flex items-center gap-1.5 shrink-0 text-[15px] t-strong text-[var(--hdr-fg)] hover:underline underline-offset-4 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" strokeWidth={2.5} aria-hidden="true" />
          <span className={scrolled ? 'max-lg:sr-only' : ''}>Voltar</span>
        </button>
        <p
          className={`flex-1 min-w-0 line-clamp-2 break-words lg:line-clamp-1 font-display text-[20px] leading-none font-extrabold [font-stretch:75%] text-[var(--hdr-fg)] transition-opacity duration-150 ${
            scrolled ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        >
          {title}
        </p>
        <HeaderButton label="Partilhar" onClick={onShare}>
          <Share2 className="w-5 h-5" aria-hidden="true" />
        </HeaderButton>
        <CalendarButton />
        <span className={scrolled ? 'max-lg:hidden' : ''}>
          <HeaderEmblem />
        </span>
      </div>
    </header>
  )
}
