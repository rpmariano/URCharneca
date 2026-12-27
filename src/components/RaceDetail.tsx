import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { confirmAction, confirmWithOption } from './ConfirmHost'
import { Bus, CheckCheck, ChevronDown, ChevronUp, Copy, Download, Globe, FileDown, FileText, Map as MapIcon, Megaphone, Pencil, RefreshCw, Trash2, Trophy, UserPlus } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LiveTrackingList, TrackingEditor } from './RaceTracking'
import { useApp } from '../context/AppContext'
import type { RegistrationBulkAction } from '../context/AppContext'
import type { Race, RaceRegistration, RaceVehicle, TransportMode, YouthAthlete } from '../types'
import { BIB_STATUS_LABELS, CATEGORIA_LABELS, REG_STATUS_LABELS, TRANSPORT_LABELS } from '../types'
import {
  computeVanAllocation,
  seatedVehicleName,
  formatLongDate,
  formatShortDate,
  generateAdminInscriptionCSV,
  generateWhatsAppSummary,
  getRaceVehicles,
} from '../utils/formatters'
import type { VehicleAllocation } from '../utils/formatters'
import { seasonOf, todayISO } from '../utils/dates'
import { markRaceSeen } from '../utils/openRaces'
import { openCreateNotice, openCreateRace } from '../utils/appEvents'
import { isDistanceTbd, raceDisplayTitle, raceTime, raceTitleParts, tidyText } from '../utils/display'
import { buildBibListPdf, buildBibRows } from '../utils/bibList'
import { saveFile } from '../utils/saveFile'
import { croquiSchedule, formatMeters, isDocNew, unmatchedMaps } from '../utils/croquiSchedule'
import { distanceOptions, registeredDistance, startForEscalao, startOfDistance, startStep, suggestDistance } from '../utils/escalaoStart'
import { cancelNotice, raceChangeNotice } from '../utils/changeNotice'
import { bibForName, buildBibIndex } from '../utils/stageSearch'
import { PhotoSheet } from './PhotoZoom'
import {
  STAGE_TEAM_FIRST,
  canRefreshStageResults,
  moreStageTeamLabel,
  nextStageTeamShown,
  stageResultsState,
  stageProvaNote,
  teamFromStage,
  teamStageProvaLine,
  teamStageSummary,
  type TeamStageResult,
} from '../utils/stageResultsState'
import { stageClubsView } from '../utils/trofeuGeneral'
import { RefreshStageResultsButton } from './RefreshStageResultsButton'
import { fetchStageResults } from '../services/trofeuResultsService'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import type { TrofeuStageResults } from '../types'
import { DetailBar } from './AppHeader'
import { CarpoolSection } from './CarpoolSection'
import { ActivityPhoto, countdownLabel } from './ActivityItems'
import { RaceVehiclesEditor, createEmptyVehicle, normalizeRaceVehiclesInput } from './RaceVehiclesEditor'
import { Sheet } from './Sheet'
import { ContextualHint } from './OnboardingCards'
import { PlaceLink } from './PlaceLink'
import { DistanceField } from './DistanceField'
import { confirmBulk } from './confirmBulk'
import { needsAction, unregisteredText } from '../utils/registrationActions'
import { bibText, rosterGroups } from '../utils/roster'
import { formTransport, myVanText, startingTransport, transportHelp, transportLabel, transportOptions, vanOutlook, vanWait } from '../utils/transport'
import { NotifyTeamToggle } from './NotifyTeamToggle'
import { useDesktopShell } from '../layout/useDesktopShell'
import { PersonAvatar } from './PersonAvatar'
import { visibleRaceDocuments } from '../utils/raceDocuments'
import {
  Button,
  Chip,
  DateBlock,
  FactStrip,
  Field,
  HeroTag,
  KIND_SINGULAR,
  KindMark,
  SectionTitle,
  SheetHeader,
  StickyActionBar,
  Tag,
  inputClass,
} from './ui'

const STATUS_HELP: Partial<Record<RaceRegistration['status'], string>> = {
  interested: 'O pedido foi enviado. O clube trata da inscrição, confirma e avisa nos Comunicados.',
  enrolled_by_admin: 'O clube já inscreveu. Se não puderes ir, cancela para libertar o lugar.',
}

/** Lugar na carrinha e, para quem vai nela, a hora e o local de saída. */
const vanStep = (race: Race, reg: RaceRegistration, van: ReturnType<typeof computeVanAllocation>) => {
  if (!TRANSPORT_LABELS[reg.transport_mode]?.usesVanSeat) return null
  const place = tidyText(race.van_departure_location)
  const leaves =
    reg.transport_mode === 'van_roundtrip' && race.van_departure_time
      ? ` Sai às ${race.van_departure_time.slice(0, 5)}${place ? `, ${place}` : ''}.`
      : ''
  const wait = vanWait(van, reg.id)
  const placed = van.vehicles.find((v) => v.passengers.some((p) => p.id === reg.id))
  if (wait > 0) return { label: 'Transporte', text: `em lista de espera (${wait}.º). Sobes se alguém cancelar.${leaves}`, done: false }
  if (placed) return { label: 'Transporte', text: `lugar garantido em ${tidyText(placed.vehicle.name)}.${leaves}`, done: true }
  return { label: 'Transporte', text: `lugar pedido.${leaves}`, done: false }
}

/**
 * O que um atleta (ou um pai) quer saber depois de se inscrever, numa linha por tema:
 * a que horas parte? como vai e a que horas sai a carrinha? a inscrição está feita? quem levanta o dorsal?
 */
const registrationSteps = (race: Race, reg: RaceRegistration, van: ReturnType<typeof computeVanAllocation>, gender?: 'M' | 'F') => {
  const steps: Array<{ label: string; text: string; done: boolean }> = []
  const start = startStep(race, reg, gender)
  if (start) steps.push(start)
  if (reg.transport_mode === 'meeting_point' && (race.meeting_point || race.meeting_time)) {
    steps.push({
      label: 'Encontro',
      text: `${race.meeting_time ? `às ${race.meeting_time.slice(0, 5)}` : 'hora a definir'}, ${tidyText(race.meeting_point) || 'local a definir'}.`,
      done: Boolean(race.meeting_point && race.meeting_time),
    })
  }
  const transport = vanStep(race, reg, van)
  if (transport) steps.push(transport)
  if (race.category === 'individual') return steps
  steps.push(
    reg.status === 'enrolled_by_admin'
      ? { label: 'Inscrição', text: 'feita pelo clube.', done: true }
      : { label: 'Inscrição', text: 'o clube ainda vai confirmar e avisa nos Comunicados.', done: false }
  )
  steps.push(
    reg.bib_status === 'delivered'
      ? { label: 'Dorsal', text: `entregue${reg.bib_number ? ` (n.º ${reg.bib_number})` : ''}.`, done: true }
      : reg.bib_status === 'at_club'
      ? { label: 'Dorsal', text: `já está no clube${reg.bib_number ? ` (n.º ${reg.bib_number})` : ''}. Levanta-o na sede.`, done: true }
      : { label: 'Dorsal', text: 'o clube levanta-o e avisa quando estiver na sede.', done: false }
  )
  return steps
}

/** Linha de facto numa lista em grelha: rótulo à esquerda, valor e nota à direita (data, local, encontro, ...). */
/** Distância de uma inscrição; enquanto o croqui não sai, diz só que está por confirmar. */
const distanceLabel = (d: string) => (isDistanceTbd([d]) ? 'Distância por confirmar' : d)

export const FactRow: React.FC<{ label: string; title: React.ReactNode; detail?: React.ReactNode }> = ({ label, title, detail }) => (
  <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3 py-3 min-h-12 items-baseline">
    <dt className="t-small t-strong text-[var(--text-2)]">{label}</dt>
    <dd className="m-0 min-w-0">
      <span className="block t-body t-strong text-[var(--text-1)]">{title}</span>
      {detail && <span className="block t-small text-[var(--text-2)]">{detail}</span>}
    </dd>
  </div>
)

/**
 * Topo de um detalhe (prova ou evento): bloco azul com o bloco de data dourado, título e linha de quando,
 * e a fotografia (se houver) por baixo. `.detail-hero` serve à barra fixa para saber quando mostrar o título.
 */
export const DetailHero: React.FC<{
  date: string
  title: string
  when: string
  desktop: boolean
  extra?: React.ReactNode
  imageUrl?: string
}> = ({ date, title, when, desktop, extra, imageUrl }) => (
  <section className={`detail-hero block-blue on-blue ${desktop ? 'px-10 pt-10 pb-9' : 'px-5 pt-3 pb-5'}`}>
    <div className={`flex items-stretch ${desktop ? 'gap-7' : 'gap-4'}`}>
      <DateBlock date={date} size={desktop ? 'xl' : 'hero'} />
      <div className={`min-w-0 flex flex-col justify-center ${desktop ? 'gap-3 py-2' : 'gap-1.5'}`}>
        <h1 className={`t-title text-[var(--hdr-fg)] ${desktop ? '!text-[50px] !leading-none' : ''}`}>{title}</h1>
        <p className={`${desktop ? 'text-[17px]' : 'text-[15px]'} leading-[1.4] text-[var(--hdr-fg)] first-letter:uppercase`}>{when}</p>
        {extra}
      </div>
    </div>
    {imageUrl && (
      <div className={desktop ? 'mt-7' : 'mt-4'}>
        <ActivityPhoto src={imageUrl} className={`w-full ${desktop ? 'h-[220px]' : 'aspect-[16/9]'}`} />
      </div>
    )}
  </section>
)



/** Partilha um link (Web Share quando existe; senão copia para a área de transferência). */
export const shareLink = async (title: string, path: string, notify: (msg: string, type?: 'success' | 'info' | 'warning') => void) => {
  const url = `${window.location.origin}${import.meta.env.BASE_URL}${path}`
  try {
    if (navigator.share) {
      await navigator.share({ title, url })
    } else {
      await navigator.clipboard.writeText(url)
      notify('Link copiado.')
    }
  } catch {
    // partilha cancelada pelo utilizador: nada a fazer
  }
}

/**
 * Detalhe de uma prova em página inteira: capa, informação, carrinha, inscritos, ferramentas de admin
 * e barra de ação fixa com o botão de inscrição (o próprio e as crianças a cargo). Requer AppProvider.
 */
export const RaceDetail: React.FC<{ race: Race; onBack: () => void }> = ({ race, onBack }) => {
  const {
    currentUser,
    profiles,
    youthAthletes,
    registrations,
    isAdminView,
    isAuthenticated,
    isSyncingTrofeu,
    checkRaceDocumentsNow,
    registerForRace,
    cancelRegistration,
    updateRegistrationByAdmin,
    confirmAllPendingForRace,
    markAllBibsAtClubForRace,
    applyToRegistrations,
    updateRace,
    deleteRace,
    showToast,
    trofeuSeasons,
    syncTrofeuResults,
    isSyncingTrofeuResults,
  } = useApp()
  // Abrir a prova tira-lhe o sinal de "nova" na navegação
  useEffect(() => {
    markRaceSeen(currentUser.id, race.id)
  }, [currentUser.id, race.id])
  const desktop = useDesktopShell()
  // "Inscrever-me" na prova em destaque (Explorar) abre a página já com a folha de inscrição
  const location = useLocation()
  const navigate = useNavigate()
  const [sheetOpen, setSheetOpen] = useState(() => Boolean((location.state as { register?: boolean } | null)?.register))
  const [vehiclesSheetOpen, setVehiclesSheetOpen] = useState(false)
  const [vanAvailDraft, setVanAvailDraft] = useState(race.van_available)
  const [vanDepDraft, setVanDepDraft] = useState(race.van_departure_time || '')
  const [vanLocDraft, setVanLocDraft] = useState(race.van_departure_location || 'Sociedade U.R. Charneca')
  const [vehiclesDraft, setVehiclesDraft] = useState<RaceVehicle[]>(() => getRaceVehicles(race))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [exportOpen, setExportOpen] = useState(false)
  const [rosterOpen, setRosterOpen] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)

  const openVehiclesSheet = () => {
    const existingVehicles = getRaceVehicles(race)
    setVanAvailDraft(race.van_available)
    setVanDepDraft(race.van_departure_time || '')
    setVanLocDraft(race.van_departure_location || 'Sociedade U.R. Charneca')
    setVehiclesDraft(existingVehicles.length > 0 ? existingVehicles : [])
    setNotifyVan(true)
    setVehiclesSheetOpen(true)
  }

  const vehiclesDraftRace = (): Race => {
    const cleaned = vanAvailDraft
      ? normalizeRaceVehiclesInput(vehiclesDraft.length > 0 ? vehiclesDraft : [createEmptyVehicle(0)])
      : []
    const totalSeats = cleaned.reduce((sum, v) => sum + v.seats, 0)
    return {
      ...race,
      van_available: cleaned.length > 0,
      van_capacity: totalSeats,
      vehicles: cleaned,
      van_departure_time: cleaned.length > 0 ? vanDepDraft || undefined : race.van_departure_time,
      van_departure_location: cleaned.length > 0 ? vanLocDraft.trim() : race.van_departure_location,
    }
  }
  // Mudou a hora ou o local de saída da carrinha: propõe avisar a equipa
  const [notifyVan, setNotifyVan] = useState(true)
  const vanChange = vehiclesSheetOpen && isAdminView ? raceChangeNotice(race, vehiclesDraftRace(), new Date()) : null

  const saveVehiclesConfig = (e: React.FormEvent) => {
    e.preventDefault()
    updateRace(vehiclesDraftRace(), notifyVan && vanChange ? vanChange : undefined)
    setVehiclesSheetOpen(false)
  }

  const today = todayISO()
  const isPast = race.date < today
  const deadlinePassed = Boolean(race.registration_deadline && race.registration_deadline < today)
  const distancesTbd = isDistanceTbd(race.distances)
  // Só as provas do Troféu têm croqui; nas outras, a distância fica por confirmar até alguém a escrever
  const waitsForCroqui = distancesTbd && race.category === 'trofeu_cascais'
  const hasCroqui = Boolean(race.documents?.some((d) => d.type === 'croqui'))
  // Depois do dia da prova ninguém inscreve, altera ou cancela (nem o admin). Antes: o admin sempre; atletas até ao prazo
  const registrationOpen = !isPast && (isAdminView || !(race.category !== 'individual' && deadlinePassed))
  const canEditRace = isAdminView || race.created_by === currentUser.id
  const isIndividual = race.category === 'individual'

  const raceRegs = useMemo(
    () => registrations.filter((r) => r.race_id === race.id && r.status !== 'cancelled'),
    [registrations, race.id]
  )
  const myReg = raceRegs.find(
    (r) =>
      (!r.is_dependent && r.athlete_id === currentUser.id) ||
      (Boolean(currentUser.is_minor_account) && r.dependent_id === currentUser.id)
  )
  const myChildren = useMemo(
    () => (currentUser.is_minor_account ? [] : youthAthletes.filter((c) => c.associated_adult_ids.includes(currentUser.id))),
    [youthAthletes, currentUser.id, currentUser.is_minor_account]
  )
  const myChildRegs = raceRegs.filter((r) => r.is_dependent && myChildren.some((c) => c.id === r.dependent_id))
  const myRegs = [...(myReg ? [myReg] : []), ...myChildRegs]

  // Inscrições que aparecem enquanto a página está aberta (acabadas de fazer) acendem uma vez
  const seenRegIds = useRef<Set<string> | null>(null)
  const [freshRegIds, setFreshRegIds] = useState<string[]>([])
  const myRegIdsKey = myRegs.map((r) => r.id).join('|')
  useEffect(() => {
    const ids = myRegIdsKey ? myRegIdsKey.split('|') : []
    if (seenRegIds.current === null) {
      seenRegIds.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seenRegIds.current!.has(id))
    ids.forEach((id) => seenRegIds.current!.add(id))
    if (fresh.length === 0) return
    // Com a folha de inscrição ainda aberta o realce ficava escondido: espera que feche (até 1 min)
    let clear = 0
    const started = Date.now()
    const wait = window.setInterval(() => {
      if (document.querySelector('[aria-modal="true"]') && Date.now() - started < 60_000) return
      window.clearInterval(wait)
      setFreshRegIds(fresh)
      clear = window.setTimeout(() => setFreshRegIds([]), 2000)
    }, 150)
    return () => {
      window.clearInterval(wait)
      window.clearTimeout(clear)
    }
  }, [myRegIdsKey])
  const van = useMemo(() => computeVanAllocation(race, raceRegs), [race, raceRegs])
  // Quem já pediu carrinha quer saber do seu lugar, e não se ela está cheia
  const myVan = myVanText(van, myRegs)
  const pendingCount = raceRegs.filter((r) => r.status === 'interested').length
  const pendingBibs = raceRegs.filter((r) => r.bib_status === 'pending').length

  // Gestão de inscrições (confirmar, dorsais, selecionar, lista de dorsais): só até ao dia da prova
  const canManage = isAdminView && !isIndividual && !isPast
  const selectedRegs = raceRegs.filter((r) => selected.has(r.id))
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const runOnSelected = async (action: RegistrationBulkAction) => {
    if (!(await confirmBulk(action, selectedRegs.filter((r) => needsAction(r, action)).length, raceDisplayTitle(race)))) return
    applyToRegistrations(race.id, [...selected], action)
    setSelected(new Set())
  }
  const confirmPending = canManage && pendingCount > 0
  const eligibleConfirm = selectedRegs.filter((r) => r.status === 'interested').length
  const eligibleAtClub = selectedRegs.filter((r) => r.bib_status === 'pending').length
  const eligibleDelivered = selectedRegs.filter((r) => r.bib_status !== 'delivered').length

  const schedule = useMemo(() => croquiSchedule(race.croqui_starts, race.course_maps), [race.croqui_starts, race.course_maps])
  const looseMaps = useMemo(() => unmatchedMaps(race.croqui_starts, race.course_maps), [race.croqui_starts, race.course_maps])
  const [mapOpen, setMapOpen] = useState<{ url: string; caption: string } | null>(null)
  // A quem pertence cada partida: "O teu escalão" e o nome das crianças a cargo
  const ownStarts = useMemo(() => {
    const people = [
      { label: 'O teu escalão', escalao: currentUser.escalao, gender: currentUser.gender },
      ...(race.open_to_children ? myChildren.map((c) => ({ label: c.name.split(' ')[0], escalao: c.escalao, gender: c.gender })) : []),
    ]
    return people.flatMap((p) => {
      const start = startForEscalao(race.croqui_starts, p.escalao, p.gender)
      return start ? [{ label: p.label, time: start.time, distance: formatMeters(start.meters) }] : []
    })
  }, [race.croqui_starts, race.open_to_children, myChildren, currentUser.escalao, currentUser.gender])
  // O transporte que o adulto marca para si passa a ser o proposto às crianças; ao fechar a janela, esquece-se
  const [myTransport, setMyTransport] = useState<TransportMode>()
  // Inscrições abertas em "Alterar": enquanto houver alguma, "Concluir" não aparece, para não se perder a alteração
  const [editingRegs, setEditingRegs] = useState<ReadonlySet<string>>(new Set())
  const markEditing = useCallback((id: string, on: boolean) => {
    setEditingRegs((prev) => {
      if (prev.has(id) === on) return prev
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const closeRegistration = () => {
    setSheetOpen(false)
    setMyTransport(undefined)
  }
  // Quem ainda não tem inscrição, para "Concluir" não parecer que ficaram todos inscritos
  const leftOut = !registrationOpen
    ? ''
    : unregisteredText(
        !myReg,
        race.open_to_children ? myChildren.filter((c) => !myChildRegs.some((r) => r.dependent_id === c.id)).map((c) => c.name) : []
      )
  const defaultTransport: TransportMode = race.van_available ? 'van_roundtrip' : 'own_transport'

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(generateWhatsAppSummary(race, raceRegs))
      showToast('Resumo copiado para o WhatsApp.')
    } catch {
      showToast('Não foi possível copiar.', 'warning')
    }
  }

  const handleDownloadCSV = () => {
    const csv = generateAdminInscriptionCSV(race, raceRegs, profiles)
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `inscricoes-${race.id}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Lista para o responsável levantar os dorsais: só inscrições confirmadas
  const bibRows = canManage ? buildBibRows(race, raceRegs, profiles, youthAthletes) : []
  const handleBibListPdf = async () => {
    const file = new File([buildBibListPdf(race, bibRows)], `dorsais-${race.date}.pdf`, { type: 'application/pdf' })
    const result = await saveFile(file)
    if (result === 'cancelled') return
    const missing = bibRows.filter((r) => !r.birthDate).length
    if (missing > 0) {
      showToast(`Lista criada. Falta a data de nascimento de ${missing} ${missing === 1 ? 'atleta' : 'atletas'}.`, 'warning')
    } else {
      showToast(`Lista de dorsais criada com ${bibRows.length} ${bibRows.length === 1 ? 'atleta' : 'atletas'}.`)
    }
  }

  const handleDelete = async () => {
    const notice = isAdminView ? cancelNotice({ ...race, time: race.start_time }, new Date()) : null
    const { ok, option } = await confirmWithOption({
      title: `Remover "${tidyText(race.title)}"?`,
      details: [
        raceRegs.length > 0
          ? `As ${raceRegs.length} inscrições desta prova são apagadas.`
          : 'A prova ainda não tem inscrições.',
        'A prova deixa de aparecer a toda a equipa. Não dá para desfazer.',
      ],
      confirmLabel: 'Remover prova',
      option: notice ? { label: 'Avisar a equipa', hint: 'Publica um comunicado a dizer que já não se realiza.' } : undefined,
    })
    if (ok) {
      deleteRace(race.id, option && notice ? notice : undefined)
      onBack()
    }
  }

  const roster = useMemo(() => rosterGroups(race, raceRegs), [race, raceRegs])

  const registerChild = (child: YouthAthlete, distance: string, transport: TransportMode, vehicleId?: string) =>
    registerForRace({
      race_id: race.id,
      athlete_id: currentUser.id,
      athlete_name: child.name,
      is_dependent: true,
      dependent_id: child.id,
      parent_name: currentUser.name,
      escalao: child.escalao,
      distance,
      transport_mode: transport,
      vehicle_id: vehicleId,
    })

  // Troféu: resultados da equipa nesta etapa (da época já sincronizada)
  const stageCode = race.category === 'trofeu_cascais' && race.trophy_stage_number ? `P${race.trophy_stage_number}` : ''
  const trofeuSeason = stageCode ? trofeuSeasons.find((s) => s.season === seasonOf(race.date)) : undefined
  const raceDocs = useMemo(() => visibleRaceDocuments(race.documents), [race.documents])
  // Dorsais da época, para mostrar na classificação (o site não os publica nos resultados)
  const stageBibs = useMemo(
    () =>
      trofeuSeason
        ? buildBibIndex([
            ...trofeuSeason.athlete_standings.map((a) => ({ name: a.name, dorsal: a.dorsal })),
            ...[...profiles, ...youthAthletes].map((p) => ({ name: p.name, dorsal: p.dorsais_trofeu?.[trofeuSeason.season] })),
          ])
        : undefined,
    [trofeuSeason, profiles, youthAthletes]
  )
  const teamResults = useMemo((): TeamStageResult[] => {
    if (!trofeuSeason || !stageCode) return []
    return trofeuSeason.athlete_standings
      .filter((a) => a.stage_results?.[stageCode] || a.points_per_stage[stageCode] !== undefined)
      .map((a) => ({
        name: a.name,
        escalao: a.escalao,
        pos: a.stage_results?.[stageCode]?.pos,
        time: raceTime(a.stage_results?.[stageCode]?.time),
        points: a.stage_results?.[stageCode]?.points ?? a.points_per_stage[stageCode],
        stagePos: a.stage_results?.[stageCode]?.stage_pos,
        stagePoints: a.stage_results?.[stageCode]?.stage_points,
      }))
      .sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999) || b.points - a.points || a.name.localeCompare(b.name, 'pt'))
  }, [trofeuSeason, stageCode])
  const teamStagePlace = useMemo(() => {
    if (!trofeuSeason || !stageCode) return undefined
    const ranked = trofeuSeason.club_standings
      .filter((c) => c.points_per_stage[stageCode] !== undefined)
      .sort((a, b) => b.points_per_stage[stageCode] - a.points_per_stage[stageCode])
    const i = ranked.findIndex((c) => c.is_urc)
    if (i < 0) return undefined
    const points = ranked[i].points_per_stage[stageCode]
    // Empates partilham o lugar (como na classificação completa da prova)
    const pos = ranked.filter((c) => c.points_per_stage[stageCode] > points).length + 1
    return { pos, points, of: ranked.length }
  }, [trofeuSeason, stageCode])
  // Classificação completa já recolhida (todos os clubes): `undefined` a ler, `null` se ainda não existe.
  // Volta a ler depois de uma atualização das classificações.
  const [stageRemote, setStageRemote] = useState<{ key: string; data: TrofeuStageResults | null } | undefined>()
  const stageKey = stageCode ? `${seasonOf(race.date)}|${stageCode}` : ''
  useEffect(() => {
    if (!stageCode || isSyncingTrofeuResults) return
    let alive = true
    fetchStageResults(seasonOf(race.date), stageCode).then(
      (data) => alive && setStageRemote({ key: stageKey, data }),
      () => alive && setStageRemote({ key: stageKey, data: null })
    )
    return () => {
      alive = false
    }
  }, [stageKey, stageCode, race.date, isSyncingTrofeuResults])
  const remoteStage = stageRemote?.key === stageKey ? stageRemote.data : undefined
  // A classificação completa da prova é a mais recente (no dia da prova atualiza-se de 5 em 5 minutos; a época,
  // uma vez por dia): tem prioridade sobre a época, que fica como recurso.
  const remoteTeam = useMemo(() => teamFromStage(remoteStage?.athletes ?? []), [remoteStage])
  // Épocas fechadas: a época pode ter sido acertada à mão e prevalece; na época em curso, a da prova é mais recente
  const preferRemote = trofeuSeason?.status === 'open' || teamResults.length === 0
  const stageTeam = preferRemote && remoteTeam.length > 0 ? remoteTeam : teamResults
  const remotePlace = useMemo(() => {
    const view = stageClubsView(remoteStage?.clubs ?? [])
    const ranked = view.filter((c) => c.pos > 0)
    const urc = ranked.find((c) => c.urc)
    return urc ? { pos: urc.pos, points: urc.gen ?? urc.prova ?? 0, of: ranked.length } : undefined
  }, [remoteStage])
  // O lugar e o número de clubes vêm da época quando já tem a prova: todos os clubes da geral oficial (a coletiva
  // da prova não lista os clubes com poucos atletas) ou, enquanto a geral não tem a prova, os clubes de Cascais
  // com os pontos da coletiva. Antes da primeira recolha, da classificação completa da prova.
  const stagePlace = teamStagePlace ?? remotePlace
  // Geral oficial (só Cascais) com prioridade; a coletiva publicada da prova aparece por baixo quando difere
  const teamProvaLine = useMemo(() => {
    const urcClub = remoteStage?.clubs.find((c) => c.urc)
    if (urcClub) return teamStageProvaLine(stagePlace, { pos: urcClub.pos, points: urcClub.points })
    const c = trofeuSeason?.club_standings.find((x) => x.is_urc)
    const pts = c?.points_per_stage_prova?.[stageCode]
    if (!trofeuSeason || pts === undefined) return null
    const pos = trofeuSeason.club_standings.filter((x) => (x.points_per_stage_prova?.[stageCode] ?? -1) > pts).length + 1
    return teamStageProvaLine(teamStagePlace, { pos, points: pts })
  }, [remoteStage, trofeuSeason, stageCode, teamStagePlace, stagePlace])
  const stageHasGeneral = stageTeam.some((a) => a.stagePoints !== undefined)
  // Os 10 melhores e depois mais 5 de cada vez; volta aos 10 ao mudar de etapa
  const [teamShown, setTeamShown] = useState(STAGE_TEAM_FIRST)
  useEffect(() => setTeamShown(STAGE_TEAM_FIRST), [stageKey])
  const moreLabel = moreStageTeamLabel(teamShown, stageTeam.length)
  // O lugar do clube na etapa também conta como resultado (a época pode ter os pontos do clube sem os atletas)
  const resultsState = stageResultsState({
    raceDate: race.date,
    today,
    teamCount: stageTeam.length + (stagePlace ? 1 : 0),
    remote: remoteStage,
  })
  // Sem resultados depois da prova: um administrador tenta logo recolhê-los do site oficial.
  // Só na época em curso (é a que a recolha atualiza) e uma vez por etapa em cada sessão da app.
  const triedResultsSync = useRef(false)
  const seasonOpen = trofeuSeason?.status === 'open'
  useEffect(() => {
    if (resultsState !== 'waiting' || !isAdminView || !isSupabaseConfigured || !seasonOpen || triedResultsSync.current) return
    triedResultsSync.current = true
    const tryKey = `urc_results_try_${stageKey}`
    try {
      if (sessionStorage.getItem(tryKey)) return
      sessionStorage.setItem(tryKey, '1')
    } catch {
      // sem sessionStorage: fica só o limite por visita
    }
    void syncTrofeuResults(true)
  }, [resultsState, isAdminView, seasonOpen, stageKey, syncTrofeuResults])
  // Atualizar à mão (qualquer membro com conta): depois da recolha, o efeito acima volta a ler a classificação
  const canRefreshResults = Boolean(stageCode) && canRefreshStageResults({
    member: isAuthenticated,
    supabase: isSupabaseConfigured,
    seasonStatus: trofeuSeason?.status,
    raceDate: race.date,
    today,
  })
  const openStageResults = () =>
    navigate(`/trofeu/etapa/${race.trophy_stage_number}?epoca=${encodeURIComponent(seasonOf(race.date))}`)

  const countdown = countdownLabel(race.date)
  const canRegisterSomeone = registrationOpen || myRegs.length > 0
  const ctaLabel = myRegs.length > 0 ? (registrationOpen ? 'Gerir inscrição' : 'Ver inscrição') : isIndividual ? 'Vou participar' : 'Inscrever'

  const shareRace = () => shareLink(race.title, `prova/${race.id}`, showToast)
  const { stage, name: raceName } = raceTitleParts(race)
  const bar = <DetailBar title={raceName} onBack={onBack} onShare={shareRace} />
  // Distâncias das crianças: só se omitem quando estão todas em Horários (o croqui pode trazer só as dos adultos)
  const childrenFact =
    race.open_to_children && race.children_distances?.length && !isDistanceTbd(race.children_distances) && !race.children_distances.every((d) => startOfDistance(race.croqui_starts, d))
      ? race.children_distances.join(' · ')
      : ''
  const hasFacts = !stage || Boolean(race.meeting_point || race.meeting_time) || waitsForCroqui || Boolean(childrenFact) || (deadlinePassed && !isPast) || Boolean(race.bib_pickup_info)
  const regState = !registrationOpen
    ? 'Fechadas'
    : race.registration_deadline && !isIndividual
    ? `Até ${formatShortDate(race.registration_deadline).split(', ')[1]}`
    : 'Abertas'

  // Gestão (admin) e Editar/Remover: na coluna da direita no telemóvel; no computador vão para a esquerda,
  // para as duas colunas ficarem equilibradas
  const adminBlock = (
    <>
        {/* Gestão */}
        {isAdminView && (
          <section className="py-6 space-y-4">
            <h2 className="t-heading text-[var(--text-1)]">Gestão</h2>
            {isPast && (
              <p className="t-small text-[var(--text-2)]">A prova já se realizou: as inscrições ficam como estavam e já não se alteram.</p>
            )}
            {!isPast && <AdminEnroll race={race} raceRegs={raceRegs} vehicles={van.vehicles} />}
            <div className="grid grid-cols-2 gap-2 [&>button]:!whitespace-normal [&>button]:!px-2 [&>button]:py-2 [&>button]:leading-tight [&>button]:text-center">
              {canManage && (
                <Button variant="secondary" size="sm" disabled={pendingBibs === 0} onClick={async () => (await confirmBulk('bib_at_club', pendingBibs, raceDisplayTitle(race), true)) && markAllBibsAtClubForRace(race.id, currentUser.name)}>
                  Dorsais no clube, todos ({pendingBibs})
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => openCreateNotice(race.id)} className={canManage ? '' : 'col-span-2'}>
                <Megaphone className="w-4 h-4" aria-hidden="true" /> Publicar comunicado
              </Button>
            </div>
            <div className="border-2 border-[var(--text-1)]">
              <button
                type="button"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((v) => !v)}
                className="w-full min-h-12 px-4 flex items-center justify-between gap-3 t-body t-strong text-[var(--text-1)] cursor-pointer pressable"
              >
                <span className="inline-flex items-center gap-2">
                  <Download className="w-4 h-4" aria-hidden="true" /> Exportar e partilhar
                </span>
                {exportOpen ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
              </button>
              {exportOpen && (
                <div className="rule-list border-t-2 border-[var(--text-1)] px-4">
                  {canManage && (
                    <ExportRow
                      icon={<FileDown className="w-4 h-4" aria-hidden="true" />}
                      title={`Lista para levantar dorsais, PDF (${bibRows.length})`}
                      detail={`Nome, data de nascimento e dorsal dos confirmados.${pendingCount > 0 ? ` ${pendingCount} ${pendingCount === 1 ? 'pedido por confirmar fica' : 'pedidos por confirmar ficam'} de fora.` : ''}`}
                      disabled={bibRows.length === 0}
                      onClick={() => void handleBibListPdf()}
                    />
                  )}
                  <ExportRow
                    icon={<Copy className="w-4 h-4" aria-hidden="true" />}
                    title="Resumo para o WhatsApp"
                    detail="Copia a lista por distância e a carrinha, pronta a colar no grupo."
                    onClick={handleCopyWhatsApp}
                  />
                  <ExportRow
                    icon={<Download className="w-4 h-4" aria-hidden="true" />}
                    title="Folha de inscrições, CSV"
                    detail="Para abrir no Excel: os dados de inscrição de cada atleta."
                    onClick={handleDownloadCSV}
                  />
                </div>
              )}
            </div>
          </section>
        )}

        {canEditRace && (
          <section className="py-6 flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" size="sm" onClick={() => openCreateRace(race)}>
              <Pencil className="w-4 h-4" aria-hidden="true" /> Editar prova
            </Button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 min-h-11 px-2 t-small t-strong text-[var(--danger)] underline underline-offset-4 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" /> Remover prova
            </button>
          </section>
        )}
    </>
  )

  // Troféu: classificação desta etapa (a equipa aqui; os outros clubes na classificação completa). Antes da prova ou sem
  // resultados publicados, diz porquê. Depois da prova passa para cima: é o que se vem ver.
  const resultsFirst = isPast || resultsState === 'results'
  const resultsBlock = stageCode ? (
          <section className="py-6 space-y-3" aria-busy={resultsState === 'loading' || isSyncingTrofeuResults}>
            <SectionTitle title="Classificação" />
            {resultsState === 'upcoming' && (
              <p className="t-small text-[var(--text-2)]">A classificação desta etapa aparece aqui depois da prova, a {formatShortDate(race.date)}.</p>
            )}
            {resultsState === 'loading' && <p className="t-small text-[var(--text-2)]">A procurar resultados…</p>}
            {resultsState === 'waiting' && (
              <div role="status" className="border-2 border-[var(--text-1)] bg-[var(--surface-raised)] p-3.5 space-y-1">
                <p className="t-body t-strong text-[var(--text-1)]">Ainda não há resultados desta etapa</p>
                <p className="t-small text-[var(--text-1)]">
                  {isSyncingTrofeuResults
                    ? 'A procurar no site do Troféu…'
                    : 'O site do Troféu ainda não os publicou. A app volta a procurar e mostra-os aqui assim que existirem.'}
                </p>
              </div>
            )}
            {resultsState === 'results' && stageTeam.length === 0 && !stagePlace && (
              <p className="t-small text-[var(--text-2)]">
                Não há resultados da U.R. Charneca nesta prova. Os outros clubes estão na classificação completa.
              </p>
            )}
            {(stagePlace || stageTeam.length > 0) && (
              <p className="t-body text-[var(--text-1)]">
                {teamStageSummary(stagePlace, stageTeam.length).map((part, i) =>
                  part.strong ? <span key={i} className="t-strong">{part.text}</span> : <React.Fragment key={i}>{part.text}</React.Fragment>
                )}
                {teamProvaLine && <span className="block t-small text-[var(--text-2)] mt-1">{teamProvaLine}</span>}
              </p>
            )}
            {stageTeam.length > 0 && (
              <ol className="rule-list m-0 p-0 list-none">
                {stageTeam.slice(0, teamShown).map((a) => (
                  <li key={`${a.escalao}|${a.name}`} className="grid grid-cols-[48px_minmax(0,1fr)_auto] gap-3 items-center min-h-12 py-2">
                    <span className="num text-[26px] text-[var(--link)]">{a.pos ?? '–'}</span>
                    <span className="min-w-0">
                      <span className="block t-body t-strong text-[var(--text-1)] truncate">{a.name}</span>
                      {/* Quebra em vez de cortar: o tempo nunca desaparece em ecrãs estreitos */}
                      <span className="block t-small text-[var(--text-2)] break-words">
                        {[a.escalao, bibForName(stageBibs, a.name) ? `Dorsal ${bibForName(stageBibs, a.name)}` : '', a.time].filter(Boolean).join(' · ')}
                      </span>
                      {stageProvaNote(a) && <span className="block t-small text-[var(--text-2)] t-num">{stageProvaNote(a)}</span>}
                    </span>
                    <span className="t-small t-strong text-[var(--text-1)] t-num">{a.points} pts</span>
                  </li>
                ))}
              </ol>
            )}
            {stageTeam.length > 0 && (
              <p className="t-small text-[var(--text-2)]" aria-live="polite">
                {stageTeam.length > teamShown ? `Os ${teamShown} melhores lugares de ${stageTeam.length}. ` : ''}
                {stageHasGeneral
                  ? 'Lugar e pontos da classificação geral do Troféu, que só conta equipas e individuais de Cascais. Quando a prova dá outro valor, aparece por baixo.'
                  : 'O lugar é dentro do escalão.'}
              </p>
            )}
            {moreLabel && (
              <Button variant="ghost" block onClick={() => setTeamShown((n) => nextStageTeamShown(n, stageTeam.length))}>
                {moreLabel}
              </Button>
            )}
            <Button variant="secondary" block onClick={openStageResults}>
              <Trophy className="w-4 h-4" aria-hidden="true" /> Ver classificação completa
            </Button>
            {canRefreshResults && <RefreshStageResultsButton block docsRaceId={isPast ? undefined : race.id} />}
          </section>
  ) : null

  return (
    <>
    {bar}
    {/* Telemóvel: 1 coluna (.detail). Computador (>= 1024 px): duas colunas (.desk-detail, layout/desktop.css) */}
    <div className={desktop ? 'desk-detail' : 'detail'}>
      <DetailHero
        date={race.date}
        title={raceName}
        when={`${[formatLongDate(race.date), race.start_time].filter(Boolean).join(', ')}${countdown ? `. ${countdown}` : ''}`}
        desktop={desktop}
        imageUrl={race.image_url}
        extra={
          (stage || race.open_to_children || isPast) && (
            <span className="flex flex-wrap gap-1.5 pt-1">
              {stage && <HeroTag>Etapa {stage} do Troféu</HeroTag>}
              {race.open_to_children && <HeroTag>Aberta a crianças</HeroTag>}
              {isPast && <HeroTag>Realizada</HeroTag>}
            </span>
          )
        }
      />
      <FactStrip
        className={desktop ? 'px-10' : ''}
        items={[
          ...(race.distances.length > 0
            ? [{ label: race.distances.length > 1 ? 'Distâncias' : 'Distância', value: distancesTbd ? 'Por confirmar' : race.distances.join(' · ') }]
            : []),
          { label: 'Local', value: <PlaceLink place={race.location} /> },
          // Prova passada: quantos foram, e não o estado das inscrições ("Realizada" já está por baixo do título)
          ...(!isPast
            ? [{ label: 'Inscrições', value: regState, accent: regState === 'Abertas' || regState.startsWith('Até') }]
            : raceRegs.length > 0
            ? [{ label: isIndividual ? 'Participantes' : 'Inscritos', value: raceRegs.length }]
            : []),
        ]}
      />

      <div className={desktop ? 'desk-detail-grid pt-4' : 'detail-body detail-grid'}>
       <div className="desk-detail-col min-w-0">
        {resultsFirst && resultsBlock}
        {/* A minha inscrição, antes de tudo: estado, hora da partida e transporte */}
        {myRegs.length > 0 && (
          <section className="pt-6 pb-2">
            <SectionTitle title={isIndividual ? 'A minha presença' : 'A minha inscrição'} />
            <div className="rule-list">
              {myRegs.map((r) => {
                const vehName = seatedVehicleName(van.vehicles, r.id)
                const personGender = r.is_dependent && r.dependent_id !== currentUser.id ? myChildren.find((c) => c.id === r.dependent_id)?.gender : currentUser.gender
                const status = isPast ? [] : registrationSteps(race, r, van, personGender)
                return (
                  <div key={r.id} className={`py-2.5 space-y-2 ${freshRegIds.includes(r.id) ? 'flash-done' : ''}`}>
                    <div className="flex items-center gap-4 min-h-12">
                      <PersonAvatar id={r.dependent_id || r.athlete_id} name={r.athlete_name} child={r.is_dependent} />
                      <div className="min-w-0 flex-1">
                        <div className="t-body t-strong text-[var(--text-1)] truncate">{r.athlete_name}</div>
                        <div className="t-small text-[var(--text-2)] break-words">
                          {distanceLabel(registeredDistance(race, r))} · {TRANSPORT_LABELS[r.transport_mode].short}
                          {/* Antes da prova, o veículo já vem na linha "Transporte" */}
                          {isPast && vehName ? ` (${vehName})` : ''}
                        </div>
                      </div>
                      <Tag tone={REG_STATUS_LABELS[r.status].tone}>{REG_STATUS_LABELS[r.status].label}</Tag>
                    </div>
                    {status.length > 0 && (
                      <ul className="m-0 p-0 list-none pl-[60px] space-y-0.5" aria-label={`Estado da inscrição de ${r.athlete_name}`}>
                        {status.map((st) => (
                          <li key={st.label} className="t-small text-[var(--text-1)] flex gap-2">
                            <span className={`mt-[7px] w-1.5 h-1.5 shrink-0 ${st.done ? 'bg-[var(--run)]' : 'bg-[var(--text-3)]'}`} aria-hidden="true" />
                            <span>
                              <span className="t-strong">{st.label}:</span> {st.text}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!isPast && <TrackingEditor reg={r} isChild={r.is_dependent} raceDate={race.date} />}
                  </div>
                )
              })}
            </div>
            {isIndividual && !isPast && STATUS_HELP[myRegs[0].status] && <p className="t-small text-[var(--text-2)] pt-3">{STATUS_HELP[myRegs[0].status]}</p>}
          </section>
        )}

        {/* Factos que não estão no topo (a etapa, as distâncias, o local e o prazo já lá estão) */}
        {hasFacts && <section className="pt-6 pb-2">
          <SectionTitle title="Informação" />
          <dl className="rule-list m-0">
            {!stage && <FactRow label="Tipo" title={<span className="inline-flex items-center gap-2"><KindMark kind={race.category} />{KIND_SINGULAR[race.category]}</span>} detail={CATEGORIA_LABELS[race.category].desc} />}
            {(race.meeting_point || race.meeting_time) && (
              <FactRow label="Encontro" title={race.meeting_time ? `Às ${race.meeting_time.slice(0, 5)}` : 'Hora a definir'} detail={tidyText(race.meeting_point) || 'Local a definir'} />
            )}
            {waitsForCroqui && <FactRow label="Distâncias" title={hasCroqui ? 'Por confirmar' : 'Saem no regulamento ou no croqui'} detail={hasCroqui ? 'Vê o croqui em Documentos e croqui.' : 'O croqui ainda não foi publicado.'} />}
            {childrenFact && <FactRow label="Crianças" title={childrenFact} />}
            {deadlinePassed && !isPast && race.registration_deadline && (
              <FactRow label="Prazo" title="Inscrições fechadas" detail={`O prazo terminou a ${formatShortDate(race.registration_deadline)}`} />
            )}
            {race.bib_pickup_info && <FactRow label="Dorsais" title={<span className="font-normal">{tidyText(race.bib_pickup_info)}</span>} />}
          </dl>
        </section>}

        {/* Horários por escalão (lidos do croqui; até ele sair, do regulamento) */}
        {schedule.length > 0 && (
          <section className="py-6 space-y-3">
            <SectionTitle title="Horários" />
            <ol className="rule-list rule-top m-0 p-0 list-none">
              {schedule.map((s) => {
                const own = ownStarts.filter((o) => o.time === s.time && o.distance === s.distance)
                return (
                <li
                  key={`${s.time}-${s.distance}`}
                  className={`grid grid-cols-[64px_minmax(0,1fr)] gap-3 py-3 ${own.length > 0 ? 'bg-[var(--tint-blue-bg)] -mx-3 px-3' : ''}`}
                >
                  <span className="num text-[22px] text-[var(--link)] t-num">{s.time}</span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 t-body t-strong text-[var(--text-1)]">
                      {s.distance}
                      {own.map((o, n) => (
                        <Tag key={`${n}-${o.label}`} tone="info">{o.label}</Tag>
                      ))}
                    </span>
                    <span className="block t-small text-[var(--text-2)] break-words">{s.escaloes}</span>
                    {s.map && (
                      <button
                        type="button"
                        onClick={() => setMapOpen({ url: s.map as string, caption: `Partida às ${s.time} · ${s.distance}` })}
                        className="mt-2 min-h-11 px-3 inline-flex items-center gap-1.5 border-2 border-[var(--text-1)] t-small t-strong text-[var(--text-1)] pressable"
                      >
                        <MapIcon className="w-4 h-4" aria-hidden="true" /> Ver percurso
                      </button>
                    )}
                  </span>
                </li>
                )
              })}
            </ol>
            {looseMaps.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {looseMaps.map((m, i) => (
                  <Button key={m.url} size="sm" variant="secondary" onClick={() => setMapOpen({ url: m.url, caption: `Percurso ${i + 1}` })}>
                    <MapIcon className="w-4 h-4" aria-hidden="true" /> Percurso {looseMaps.length > 1 ? i + 1 : ''}
                  </Button>
                ))}
              </div>
            )}
            <p className="t-small text-[var(--text-3)]">{hasCroqui ? (race.course_maps?.length ? 'Do croqui oficial da prova. A partida, a meta e o sentido estão marcados no croqui.' : 'Dos documentos oficiais da prova. Confirma no croqui.') : 'Do regulamento da prova. O croqui ainda não saiu e pode trazer alterações.'}</p>
          </section>
        )}
        {mapOpen && (
          <PhotoSheet name="Percurso" ariaLabel="Mapa do percurso" alt={`Mapa do percurso: ${mapOpen.caption}`} photo={mapOpen.url} caption={mapOpen.caption} onClose={() => setMapOpen(null)} />
        )}

        {/* Sobre */}
        {(race.description || isIndividual || race.external_url) && (
          <section className="py-6 space-y-3">
            <SectionTitle title="Sobre a prova" />
            <div className="rule-top pt-3 space-y-3">
              {race.description && <p className="t-body text-[var(--text-1)] whitespace-pre-line">{tidyText(race.description)}</p>}
              {isIndividual && <p className="t-small text-[var(--text-2)]">Proposta por {race.created_by_name}</p>}
              {race.external_url && (
                <a
                  href={race.external_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-11 t-body t-strong text-[var(--link)] underline underline-offset-4"
                >
                  Site oficial da prova <Globe className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>
        )}

        {/* Documentação oficial & Croqui (Troféu de Cascais) */}
        {(race.category === 'trofeu_cascais' || Boolean(race.documents?.length)) && (
          <section className="py-6 space-y-3">
            <div className="flex items-end justify-between gap-2 pb-2">
              <h2 className="t-heading text-[var(--text-1)]">Documentos e croqui</h2>
              {hasCroqui ? (
                <Tag tone="ok">Croqui disponível</Tag>
              ) : (
                <Tag tone="warn">Aguarda croqui</Tag>
              )}
            </div>

            {isPast && !docsOpen && raceDocs.length > 0 ? (
              <Button variant="secondary" size="sm" aria-expanded={false} onClick={() => setDocsOpen(true)}>
                <ChevronDown className="w-4 h-4" aria-hidden="true" /> Ver documentos ({raceDocs.length})
              </Button>
            ) : raceDocs.length > 0 ? (
              <div className="rule-list">
                {raceDocs.map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="row-link min-h-14 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <FileText className="w-5 h-5 text-[var(--link)] shrink-0" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block t-body t-strong text-[var(--text-1)] break-words">{tidyText(doc.title)}</span>
                        <span className="block t-small text-[var(--text-2)]">
                          Detetado a {new Date(doc.detected_at).toLocaleDateString('pt-PT')}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {isDocNew(doc, today) && <Tag tone="danger">Novo</Tag>}
                      <Globe className="w-4 h-4 text-[var(--text-1)]" aria-hidden="true" />
                    </span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="rule-top pt-3 t-small text-[var(--text-2)]">
                Ainda não foi publicada documentação adicional para esta etapa.
              </p>
            )}

            {(!isPast || docsOpen) && <div className="bg-[var(--surface-raised)] p-3.5 space-y-2">
              <div className="t-small text-[var(--text-1)]">
                {isPast
                  ? 'Prova concluída. Arquivo documental sincronizado.'
                  : 'Verificação automática 2 vezes por semana até à data da prova (procura croquis e regulamentos).'}
              </div>
              <div className="flex flex-wrap gap-2">
                {/* Um só "Atualizar" por página: no dia da prova é o da classificação, que procura também os documentos */}
                {!isPast && !canRefreshResults && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={isSyncingTrofeu ? undefined : 'Atualizar os documentos'}
                    disabled={isSyncingTrofeu}
                    onClick={() => void checkRaceDocumentsNow(race.id)}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingTrofeu ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {isSyncingTrofeu ? 'A atualizar…' : 'Atualizar'}
                  </Button>
                )}
              </div>
            </div>}
          </section>
        )}

        {!resultsFirst && resultsBlock}

        {desktop && adminBlock}
       </div>
       <div className={`desk-detail-col min-w-0${desktop ? '' : ' detail-side'}`}>
        {/* Carrinhas e veículos do clube */}
        {(race.van_available || (isAdminView && !isIndividual && !isPast)) && (
          <section className="py-6 space-y-3">
            <div className="flex items-end justify-between gap-3 pb-2">
              <h2 className="t-heading text-[var(--text-1)]">Carrinhas</h2>
              {race.van_available && (
                <span className="t-small t-strong text-[var(--link)] text-right">
                  {van.availableSeats > 0
                    ? `${van.availableSeats} ${van.availableSeats === 1 ? 'vaga' : 'vagas'} de transporte`
                    : 'Carrinhas cheias'}
                  <span className="sr-only">, {van.confirmedPassengers.length} de {van.capacity} lugares ocupados</span>
                </span>
              )}
            </div>

            {!race.van_available ? (
              <div className="rule-top pt-3 space-y-2.5">
                <p className="t-small text-[var(--text-2)]">
                  Sem carrinha definida para esta prova. Podes ativar e indicar os veículos, lugares e condutores diretamente aqui.
                </p>
                <Button size="sm" variant="secondary" onClick={openVehiclesSheet}>
                  <Bus className="w-4 h-4" aria-hidden="true" /> Definir carrinhas e veículos
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rule-list">
                  <dl className="m-0">
                    <FactRow
                      label="Saída"
                      title={race.van_departure_time ? `Às ${race.van_departure_time}` : 'Hora a definir'}
                      detail={tidyText(race.van_departure_location)}
                    />
                  </dl>
                  {van.vehicles.map((va) => (
                    <div key={va.vehicle.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="t-body t-strong text-[var(--text-1)] truncate">{va.vehicle.name}</div>
                          <div className="t-small text-[var(--text-2)]">
                            Condutor: <span className="text-[var(--text-1)]">{va.vehicle.driver_name || 'a definir'}</span>
                          </div>
                        </div>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="num-wide text-[22px] text-[var(--text-1)]">
                            {va.occupiedSeats}/{va.vehicle.seats}
                          </span>
                          <Tag tone={va.availableSeats > 0 ? 'ok' : 'neutral'}>
                            {va.availableSeats > 0 ? `${va.availableSeats} ${va.availableSeats === 1 ? 'vago' : 'vagos'}` : 'Lotado'}
                          </Tag>
                        </span>
                      </div>

                      <div
                        className="h-2 bg-[var(--surface-raised)] overflow-hidden"
                        role="progressbar"
                        aria-label={`Ocupação de ${va.vehicle.name}`}
                        aria-valuemin={0}
                        aria-valuemax={va.vehicle.seats}
                        aria-valuenow={va.occupiedSeats}
                      >
                        <div
                          className="h-full bg-[var(--run)]"
                          style={{ width: `${Math.min(100, (va.occupiedSeats / Math.max(1, va.vehicle.seats)) * 100)}%` }}
                        />
                      </div>

                      <p className="t-small text-[var(--text-1)]">
                        {va.passengers.length > 0
                          ? va.passengers
                              .map((p) => `${p.athlete_name}${p.transport_mode === 'van_return_only' ? ' (só volta)' : ''}`)
                              .join(', ')
                          : 'Ainda sem atletas inscritos neste veículo.'}
                      </p>
                    </div>
                  ))}
                </div>

                {van.waitlistPassengers.length > 0 && (
                  <p className="t-small t-strong bg-[var(--surface-raised)] text-[var(--text-1)] px-3 py-2">
                    Lista de espera: {van.waitlistPassengers.map((p) => p.athlete_name).join(', ')}
                  </p>
                )}

                {isAdminView && !isPast && (
                  <Button size="sm" variant="secondary" onClick={openVehiclesSheet}>
                    <Bus className="w-4 h-4" aria-hidden="true" /> Gerir veículos e condutores
                  </Button>
                )}
              </div>
            )}
          </section>
        )}

        <CarpoolSection offers={van.carpoolOffers} needs={van.carpoolNeeds} isPast={isPast} />

        {/* Ligações para acompanhar em direto (até ao dia da prova) */}
        {!isPast && <LiveTrackingList regs={raceRegs} />}

        {/* Inscritos */}
        <section className="py-6 space-y-4">
          <SectionTitle title={isPast ? 'Quem foi' : 'Quem vai'} count={raceRegs.length} />
          {raceRegs.length === 0 && <p className="rule-top pt-3 t-body text-[var(--text-2)]">{isPast ? 'Ninguém da equipa se inscreveu nesta prova.' : 'Ainda ninguém se inscreveu. Sê o primeiro.'}</p>}
          {isPast && raceRegs.length > 0 && (
            <Button variant="secondary" size="sm" aria-expanded={rosterOpen} onClick={() => setRosterOpen((v) => !v)}>
              {rosterOpen ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
              {rosterOpen ? 'Esconder a lista' : `Ver a lista (${raceRegs.length})`}
            </Button>
          )}
          {canManage && raceRegs.length > 0 && (
            <ContextualHint id="admin-select">
              Escolhe inscrições com a caixa à esquerda para confirmar ou marcar dorsais só de algumas. "Pendentes" e "Todos" escolhem de uma vez.
            </ContextualHint>
          )}
          {canManage && raceRegs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Selecionar inscrições">
              <Chip onClick={() => setSelected(new Set(raceRegs.filter((r) => r.status === 'interested').map((r) => r.id)))}>
                Pendentes ({pendingCount})
              </Chip>
              <Chip onClick={() => setSelected(new Set(raceRegs.map((r) => r.id)))}>Todos ({raceRegs.length})</Chip>
            </div>
          )}
          {(!isPast || rosterOpen) && roster.map(({ title, note, regs: list }) => (
            <div key={`${title}|${note ?? ''}`}>
              <h3 className="flex items-end justify-between gap-3 pb-1.5 t-body t-strong text-[var(--text-1)]">
                <span>
                  {title}
                  {note && <span className="block t-small font-normal text-[var(--text-2)]">{note}</span>}
                </span>
                <span className="num-wide text-[20px] text-[var(--link)]">{list.length}</span>
              </h3>
              <div className="rule-list">
                {list.map((r) => (
                  <RosterRow
                    key={r.id}
                    reg={r}
                    admin={canManage}
                    canRemove={isAdminView && !isPast}
                    selectable={canManage}
                    checked={selected.has(r.id)}
                    onToggle={() => toggleSelected(r.id)}
                    onPatch={(patch) => updateRegistrationByAdmin(r.id, patch)}
                    onRemove={() => cancelRegistration(r.id)}
                  />
                ))}
              </div>
            </div>
          ))}
          {canManage && selected.size > 0 && (
            <div
              className="sticky z-20 bottom-[calc(92px+env(safe-area-inset-bottom,0px))] bg-[var(--surface-card)] border-2 border-[var(--text-1)] p-3 space-y-2.5 sheet-in"
              role="region"
              aria-label="Ações sobre as inscrições escolhidas"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="t-body t-strong text-[var(--text-1)]">
                  {selected.size} {selected.size === 1 ? 'escolhida' : 'escolhidas'}
                </span>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  Limpar
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2 [&>button]:!whitespace-normal [&>button]:!px-1.5 [&>button]:leading-tight [&>button]:text-center">
                <Button size="sm" disabled={eligibleConfirm === 0} onClick={() => runOnSelected('confirm')}>
                  Confirmar ({eligibleConfirm})
                </Button>
                <Button size="sm" variant="secondary" disabled={eligibleAtClub === 0} onClick={() => runOnSelected('bib_at_club')}>
                  Dorsal no clube ({eligibleAtClub})
                </Button>
                <Button size="sm" variant="secondary" disabled={eligibleDelivered === 0} onClick={() => runOnSelected('bib_delivered')}>
                  Entregue ({eligibleDelivered})
                </Button>
              </div>
            </div>
          )}
        </section>

        {!desktop && adminBlock}
       </div>
      </div>

      {/* Prova passada de quem não foi: a barra não teria nenhuma ação */}
      {(!isPast || myRegs.length > 0) && <StickyActionBar
        summary={
          // Telemóvel, com pedidos por confirmar: os dois botões ocupam a barra toda (a data está no topo da página)
          confirmPending && !desktop ? null : <>
            <div className="t-body t-strong text-[var(--text-1)] truncate">
              {[formatShortDate(race.date), race.start_time].filter(Boolean).join(' · ')}
            </div>
            <div className="t-small text-[var(--text-2)] truncate">
              {isPast
                ? `${raceRegs.length} ${isIndividual ? 'participante' : 'inscrito'}${raceRegs.length === 1 ? '' : 's'}`
                : !registrationOpen
                ? 'Inscrições fechadas'
                : myVan
                ? myVan
                : race.van_available
                ? van.availableSeats > 0
                  ? `Carrinha: ${van.availableSeats} ${van.availableSeats === 1 ? 'lugar livre' : 'lugares livres'}`
                  : 'Carrinha cheia'
                : `${raceRegs.length} ${raceRegs.length === 1 ? 'inscrito' : 'inscritos'}`}
            </div>
          </>
        }
      >
        {/* Admin com pedidos por confirmar: confirmá-los é a ação principal, ao lado da sua própria inscrição */}
        {confirmPending && (
          <Button className="flex-1 max-lg:px-3 lg:flex-none lg:w-[240px] lg:min-h-[54px] lg:text-[17px]" aria-label={`Confirmar ${pendingCount} ${pendingCount === 1 ? 'pendente' : 'pendentes'}`} onClick={async () => (await confirmBulk('confirm', pendingCount, raceDisplayTitle(race))) && confirmAllPendingForRace(race.id)}>
            <CheckCheck className="w-4 h-4" aria-hidden="true" /> Confirmar {pendingCount}
            {desktop && (pendingCount === 1 ? ' pendente' : ' pendentes')}
          </Button>
        )}
        <Button className={`${confirmPending ? 'flex-1 max-lg:px-2 max-lg:whitespace-normal max-lg:leading-tight lg:flex-none lg:w-[240px]' : 'min-w-[44%] lg:w-[332px]'} lg:min-w-0 lg:min-h-[54px] lg:text-[17px]`} disabled={!canRegisterSomeone} variant={myRegs.length > 0 || confirmPending ? 'secondary' : 'primary'} onClick={() => setSheetOpen(true)}>
          {ctaLabel}
        </Button>
      </StickyActionBar>}

      {sheetOpen && (
        <Sheet persistent onClose={closeRegistration} ariaLabel={isIndividual ? 'A minha presença' : 'Inscrição'}>
          <SheetHeader title={isIndividual ? 'A minha presença' : 'Inscrição'} subtitle={raceName} onClose={closeRegistration} />
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
            {!registrationOpen && !myReg && (
              <p className="t-body text-[var(--text-2)]">{isPast ? 'Esta prova já se realizou.' : 'As inscrições estão fechadas.'}</p>
            )}
            {currentUser.is_minor_account && !race.open_to_children && !myReg && (
              <p className="t-body text-[var(--text-2)]">Esta prova não está aberta a escalões jovens.</p>
            )}
            {(registrationOpen || myReg) && (!currentUser.is_minor_account || race.open_to_children || Boolean(myReg)) && (
              <RegistrationRow
                race={race}
                name={currentUser.name}
                personId={currentUser.id}
                child={Boolean(currentUser.is_minor_account)}
                isSelf
                trofeuDorsal={
                  race.category === 'trofeu_cascais'
                    ? currentUser.dorsais_trofeu?.['2026/2027'] || currentUser.dorsal_trofeu
                    : undefined
                }
                existing={myReg}
                raceRegs={raceRegs}
                vehicleAllocations={van.vehicles}
                escalao={currentUser.escalao}
                gender={currentUser.gender}
                distances={distanceOptions(race, Boolean(currentUser.is_minor_account), currentUser.escalao, currentUser.gender)}
                defaultTransport={defaultTransport}
                onTransportPick={setMyTransport}
                onEditing={markEditing}
                locked={!registrationOpen}
                onSubmit={(distance, transport, seats, vehicleId) =>
                  registerForRace({
                    race_id: race.id,
                    athlete_id: currentUser.id,
                    athlete_name: currentUser.name,
                    is_dependent: Boolean(currentUser.is_minor_account),
                    dependent_id: currentUser.is_minor_account ? currentUser.id : undefined,
                    escalao: currentUser.escalao,
                    distance,
                    transport_mode: transport,
                    vehicle_id: vehicleId,
                    carpool_seats: seats,
                  })
                }
                onCancel={myReg ? () => cancelRegistration(myReg.id) : undefined}
              />
            )}

            {!currentUser.is_minor_account &&
              myChildren.length > 0 &&
              (race.open_to_children ? (
                myChildren.map((child) => {
                  const reg = raceRegs.find((r) => r.is_dependent && r.dependent_id === child.id)
                  if (!registrationOpen && !reg) return null
                  return (
                    <RegistrationRow
                      key={child.id}
                      race={race}
                      name={child.name}
                      personId={child.id}
                      child
                      gender={child.gender}
                      trofeuDorsal={
                        race.category === 'trofeu_cascais'
                          ? child.dorsais_trofeu?.['2026/2027'] || child.dorsal_trofeu
                          : undefined
                      }
                      existing={reg}
                      raceRegs={raceRegs}
                      vehicleAllocations={van.vehicles}
                      escalao={child.escalao}
                      distances={distanceOptions(race, true, child.escalao, child.gender)}
                      defaultTransport={myTransport || myReg?.transport_mode || defaultTransport}
                      onEditing={markEditing}
                      locked={!registrationOpen}
                      onSubmit={(distance, transport, _seats, vehicleId) => registerChild(child, distance, transport, vehicleId)}
                      onCancel={reg ? () => cancelRegistration(reg.id) : undefined}
                    />
                  )
                })
              ) : (
                <p className="t-small text-[var(--text-2)]">Esta prova não está aberta a crianças.</p>
              ))}
          </div>
          {myRegs.length > 0 && editingRegs.size === 0 && (
            <div
              className="shrink-0 px-5 pt-3 space-y-2 border-t-[3px] border-[var(--rule-strong)]"
              style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}
            >
              {leftOut && <p className="t-small text-[var(--text-1)]">{leftOut}</p>}
              {/* Com alguém por inscrever, a ação principal é o pedido dessa pessoa, não fechar a janela */}
              <Button block variant={leftOut ? 'secondary' : 'primary'} onClick={closeRegistration}>
                {registrationOpen ? 'Concluir' : 'Fechar'}
              </Button>
            </div>
          )}
        </Sheet>
      )}

      {vehiclesSheetOpen && (
        <Sheet persistent onClose={() => setVehiclesSheetOpen(false)} ariaLabel="Gerir carrinhas e condutores">
          <SheetHeader
            title="Carrinhas e veículos"
            subtitle={raceName}
            onClose={() => setVehiclesSheetOpen(false)}
          />
          <form onSubmit={saveVehiclesConfig} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <RaceVehiclesEditor
              vanAvailable={vanAvailDraft}
              onVanAvailableChange={setVanAvailDraft}
              departureTime={vanDepDraft}
              onDepartureTimeChange={setVanDepDraft}
              departureLocation={vanLocDraft}
              onDepartureLocationChange={setVanLocDraft}
              vehicles={vehiclesDraft}
              onVehiclesChange={setVehiclesDraft}
              profiles={profiles}
            />
            <NotifyTeamToggle notice={vanChange} checked={notifyVan} onChange={setNotifyVan} />
            <div className="flex gap-2 pt-2">
              <Button type="submit" className="flex-1">
                Guardar veículos
              </Button>
              <Button type="button" variant="ghost" onClick={() => setVehiclesSheetOpen(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
    </>
  )
}

/** Uma opção de exportação: a ação e o que sai. */
const ExportRow: React.FC<{ icon: React.ReactNode; title: string; detail: string; disabled?: boolean; onClick: () => void }> = ({
  icon,
  title,
  detail,
  disabled,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="row-link w-full min-h-14 py-2.5 flex items-start gap-3 text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
  >
    <span className="pt-0.5 text-[var(--link)]">{icon}</span>
    <span className="min-w-0">
      <span className="block t-body t-strong text-[var(--text-1)]">{title}</span>
      <span className="block t-small text-[var(--text-2)]">{detail}</span>
    </span>
  </button>
)

const VehicleSelectField: React.FC<{
  vehicles: VehicleAllocation[]
  value: string
  onChange: (val: string) => void
}> = ({ vehicles, value, onChange }) => {
  // O condutor fica na dica: dentro da opção o texto era cortado no telemóvel
  const driver = vehicles.find((va) => va.vehicle.id === value)?.vehicle.driver_name
  return (
    <Field label="Veículo" hint={driver ? `Condutor: ${driver}` : undefined}>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Qualquer com vaga</option>
        {vehicles.map((va) => (
          <option key={va.vehicle.id} value={va.vehicle.id}>
            {va.vehicle.name}
            {va.availableSeats > 0 ? ` · ${va.availableSeats} ${va.availableSeats === 1 ? 'vago' : 'vagos'}` : ' · Lotado'}
          </option>
        ))}
      </select>
    </Field>
  )
}

// ---------------------------------------------------------------------------
// Linha de inscrição (adulto ou criança)
// ---------------------------------------------------------------------------
const RegistrationRow: React.FC<{
  race: Race
  name: string
  personId?: string
  child?: boolean
  escalao: string
  gender?: 'M' | 'F'
  isSelf?: boolean
  trofeuDorsal?: string
  existing?: RaceRegistration
  /** todas as inscrições ativas da prova, para dizer já se há lugar na carrinha */
  raceRegs: RaceRegistration[]
  vehicleAllocations?: VehicleAllocation[]
  distances: string[]
  defaultTransport: TransportMode
  /** avisa do transporte marcado antes de enviar, para as crianças a cargo o acompanharem */
  onTransportPick?: (mode: TransportMode | undefined) => void
  /** avisa que uma inscrição já feita está a ser alterada (ou que deixou de estar) */
  onEditing?: (personId: string, on: boolean) => void
  locked?: boolean
  onSubmit: (distance: string, transport: TransportMode, carpoolSeats?: number, vehicleId?: string) => void
  onCancel?: () => void
}> = ({
  race,
  name,
  personId,
  child,
  escalao,
  gender,
  isSelf,
  trofeuDorsal,
  existing,
  raceRegs,
  vehicleAllocations = [],
  distances,
  defaultTransport,
  onTransportPick,
  onEditing,
  locked,
  onSubmit,
  onCancel,
}) => {
  const [editingState, setEditing] = useState(false)
  const editing = editingState || !existing
  const changing = editingState && Boolean(existing) && !locked
  useEffect(() => {
    if (!personId || !changing) return
    onEditing?.(personId, true)
    return () => onEditing?.(personId, false)
  }, [personId, changing, onEditing])
  // A distância inscrita, a única que existe ou a do escalão; sem certeza fica por escolher
  const [distance, setDistance] = useState(
    existing && distances.includes(existing.distance) ? existing.distance : suggestDistance(distances, race.croqui_starts, escalao, gender)
  )
  const needsDistance = distances.length > 0 && !distance
  const [picked, setPicked] = useState<TransportMode | undefined>()
  const transport = formTransport(picked, existing?.transport_mode, defaultTransport, child)
  const pickTransport = (mode: TransportMode | undefined) => {
    setPicked(mode)
    onTransportPick?.(mode)
  }
  const [vehicleId, setVehicleId] = useState(existing?.vehicle_id || '')
  const [seats, setSeats] = useState(existing?.carpool_seats || 3)

  const { isAdminView, withUndo } = useApp()
  const radioName = useId()
  const cardRef = useRef<HTMLDivElement>(null)
  // Depois de uma ação o botão usado desaparece: o foco passa para o cartão da pessoa (e não para o <body>)
  const [actions, setActions] = useState(0)
  useEffect(() => {
    if (actions > 0) cardRef.current?.focus()
  }, [actions])
  const done = () => setActions((n) => n + 1)

  const isIndividual = race.category === 'individual'
  const firstName = name.split(' ')[0]
  // Os atletas pedem a inscrição (fica pendente); o administrador inscreve logo
  const submitLabel = existing
    ? 'Guardar'
    : isIndividual
    ? 'Vou participar'
    : isAdminView
    ? child && !isSelf
      ? `Inscrever ${firstName}`
      : 'Inscrever-me'
    : child && !isSelf
    ? `Pedir inscrição ${gender === 'F' ? 'da' : gender === 'M' ? 'do' : 'de'} ${firstName}`
    : 'Pedir inscrição'
  const usesVanSeat = Boolean(TRANSPORT_LABELS[transport]?.usesVanSeat)
  // A criança a cargo é tratada pelo nome; quem se inscreve a si próprio, por tu
  const aboutChild = Boolean(child) && !isSelf
  const article = gender === 'F' ? 'a ' : gender === 'M' ? 'o ' : ''
  const outlook = editing && !locked ? vanOutlook(race, raceRegs, existing, transport) : null
  const existingVehicleName = existing ? seatedVehicleName(vehicleAllocations, existing.id) : undefined

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="group"
      aria-label={`Inscrição de ${name}: ${existing ? REG_STATUS_LABELS[existing.status].label : 'por fazer'}`}
      className="card-raised p-4 space-y-4"
    >
      <div className="flex items-center gap-3">
        <PersonAvatar id={personId} name={name} child={child} />
        <div className="min-w-0 flex-1">
          <div className="t-item text-[var(--text-1)] truncate">{name}</div>
          <div className="t-small text-[var(--text-2)] break-words">
            {existing && !editing
              ? `${distanceLabel(registeredDistance(race, existing))} · ${TRANSPORT_LABELS[existing.transport_mode].short}${existingVehicleName ? ` (${existingVehicleName})` : ''}`
              : child && !isSelf
              ? 'Criança a meu cargo'
              : 'Eu'}
          </div>
        </div>
        {trofeuDorsal && (
          <span className="flex flex-col items-end shrink-0">
            <span className="t-label text-[var(--text-2)]" aria-hidden="true">Dorsal 26/27</span>
            <span className="t-num text-[24px] font-extrabold leading-tight text-[var(--link)]" aria-hidden="true">{trofeuDorsal}</span>
            <span className="sr-only">Dorsal do Troféu 2026/27: {trofeuDorsal}</span>
          </span>
        )}
      </div>
      {existing && (
        <div>
          <Tag tone={REG_STATUS_LABELS[existing.status].tone}>{REG_STATUS_LABELS[existing.status].label}</Tag>
        </div>
      )}

      {editing && !locked ? (
        <div className="space-y-4">
          <DistanceField options={distances} value={distance} onChange={setDistance} starts={race.croqui_starts} escalao={escalao} gender={gender} />
          <fieldset className="m-0 px-0 pt-0 pb-4 border-0 min-w-0">
            <legend className="p-0 w-full">
              <span className="flex items-baseline justify-between gap-3 pb-2">
                <span className="t-heading text-[var(--text-1)]">{aboutChild ? `Como vai ${article}${firstName}?` : 'Como vais?'}</span>
                {race.van_available && vehicleAllocations.length > 0 && (
                  <span className="t-small t-strong text-[var(--link)] text-right">
                    {(() => {
                      if (existing && outlook?.wait === 0) return 'Com lugar na carrinha'
                      const free = vehicleAllocations.reduce((s, va) => s + Math.max(0, va.availableSeats), 0)
                      return free > 0 ? `${free} ${free === 1 ? 'vaga' : 'vagas'} de transporte` : 'Carrinhas cheias'
                    })()}
                  </span>
                )}
              </span>
            </legend>
            <div className="rule-list">
              {transportOptions(race, child).map((t) => (
                <label key={t} className="grid grid-cols-[24px_minmax(0,1fr)] gap-3 items-center min-h-12 py-2 cursor-pointer">
                  <input
                    type="radio"
                    name={radioName}
                    value={t}
                    checked={transport === t}
                    onChange={() => pickTransport(t)}
                    className="w-[22px] h-[22px] m-0"
                  />
                  <span className="text-[16px] t-strong text-[var(--text-1)] leading-tight">{transportLabel(t, aboutChild)}</span>
                </label>
              ))}
            </div>
            <p className="t-small text-[var(--text-1)] pt-2.5">{transportHelp(transport, race, aboutChild)}</p>
            {/* Dito antes de enviar: com a carrinha cheia, o pedido entra na lista de espera */}
            <div role="status">
              {outlook && outlook.wait > 0 && (
                <div className="pt-3">
                  <p className="t-body t-strong text-[var(--text-1)] border-2 border-dashed border-[var(--text-2)] px-3 py-2.5">
                    {aboutChild ? `Carrinha cheia: ${article}${firstName} fica` : 'Carrinha cheia: ficas'} em {outlook.wait}.º na lista de espera.
                  </p>
                </div>
              )}
            </div>
          </fieldset>
          {race.van_available && usesVanSeat && vehicleAllocations.length > 0 && (
            <VehicleSelectField vehicles={vehicleAllocations} value={vehicleId} onChange={setVehicleId} />
          )}
          {transport === 'carpool_offer' && !child && (
            <Field label="Lugares livres no carro">
              <input type="number" min={1} max={8} className={inputClass} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
            </Field>
          )}
          <div className="flex gap-2">
            <Button
              className="flex-1"
              disabled={needsDistance}
              onClick={() => {
                onSubmit(
                  distance,
                  transport,
                  transport === 'carpool_offer' ? seats : undefined,
                  usesVanSeat ? vehicleId || undefined : undefined
                )
                setEditing(false)
                done()
              }}
            >
              {submitLabel}
            </Button>
            {existing && (
              <Button
                variant="ghost"
                onClick={() => {
                  pickTransport(undefined)
                  setEditing(false)
                  done()
                }}
              >
                Cancelar
              </Button>
            )}
          </div>
          {!existing && !isIndividual && !isAdminView && (
            <p className="t-small text-[var(--text-3)]">O pedido fica pendente até o clube confirmar a inscrição.</p>
          )}
        </div>
      ) : (
        existing &&
        !locked && (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setEditing(true)
                done()
              }}
            >
              Alterar
            </Button>
            {onCancel && (
              <button
                type="button"
                className="inline-flex items-center min-h-11 px-2 t-small t-strong text-[var(--danger)] underline underline-offset-4 cursor-pointer"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: `Cancelar a inscrição de ${firstName}?`,
                    details: [
                      `${tidyText(race.title)}, ${formatShortDate(race.date)}.`,
                      ...(TRANSPORT_LABELS[existing.transport_mode]?.usesVanSeat ? ['O lugar na carrinha fica livre para quem está em lista de espera.'] : []),
                      ...(existing.status === 'enrolled_by_admin' ? ['O clube já tinha confirmado a inscrição e é avisado.'] : []),
                    ],
                    confirmLabel: 'Cancelar inscrição',
                    cancelLabel: 'Manter inscrição',
                  })
                  if (ok) {
                    withUndo(`Inscrição de ${firstName} cancelada.`, onCancel)
                    done()
                  }
                }}
              >
                Cancelar inscrição
              </button>
            )}
          </div>
        )
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Linha da lista de inscritos (com controlos de admin)
// ---------------------------------------------------------------------------
const RosterRow: React.FC<{
  reg: RaceRegistration
  admin: boolean
  canRemove: boolean
  selectable?: boolean
  checked?: boolean
  onToggle?: () => void
  onPatch: (patch: Partial<RaceRegistration>) => void
  onRemove: () => void
}> = ({ reg, admin, canRemove, selectable, checked, onToggle, onPatch, onRemove }) => {
  const { withUndo } = useApp()
  const [open, setOpen] = useState(false)
  const [bib, setBib] = useState(reg.bib_number || '')
  const editable = admin || canRemove
  return (
    <div>
      <div className="flex items-center">
        {selectable && (
          <label className="w-11 h-14 flex items-center justify-center shrink-0 cursor-pointer -ml-2.5">
            <input
              type="checkbox"
              checked={Boolean(checked)}
              onChange={onToggle}
              aria-label={`Selecionar ${reg.athlete_name}`}
              className="w-5 h-5 accent-[var(--run)] cursor-pointer"
            />
          </label>
        )}
        <button
          type="button"
          className="flex-1 min-w-0 min-h-14 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-left cursor-pointer disabled:cursor-default row-link"
          disabled={!editable}
          aria-expanded={editable ? open : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          <PersonAvatar id={reg.dependent_id || reg.athlete_id} name={reg.athlete_name} child={reg.is_dependent} size={36} />
          {/* Em ecrãs estreitos o estado passa para baixo, em vez de apertar o nome até partir as palavras */}
          <div className="min-w-0 flex-1 basis-32">
            <div className="t-body t-strong text-[var(--text-1)] break-words">{reg.athlete_name}</div>
            <div className="t-small text-[var(--text-3)] break-words">
              {/* Cada parte muda de linha inteira, se couber: "dorsal 1129 entregue" */}
              {[reg.is_dependent && reg.parent_name ? `Resp. ${reg.parent_name}` : '', TRANSPORT_LABELS[reg.transport_mode].short, bibText(reg, admin)]
                .filter(Boolean)
                .map((part, i, all) => (
                  <React.Fragment key={part}>
                    <span className="inline-block max-w-full">{i < all.length - 1 ? `${part}\u00a0·` : part}</span>{' '}
                  </React.Fragment>
                ))}
            </div>
          </div>
          <span className="ml-auto">
            <Tag tone={REG_STATUS_LABELS[reg.status].tone}>{REG_STATUS_LABELS[reg.status].label}</Tag>
          </span>
        </button>
      </div>
      {open && editable && (
        <div className="pb-4 pt-1 space-y-3">
          {admin && (
            <>
              <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
                <Field label="Estado">
                  <select
                    className={inputClass}
                    value={reg.status}
                    onChange={(e) => onPatch({ status: e.target.value as RaceRegistration['status'] })}
                  >
                    <option value="interested">{REG_STATUS_LABELS.interested.label}</option>
                    <option value="enrolled_by_admin">{REG_STATUS_LABELS.enrolled_by_admin.label}</option>
                  </select>
                </Field>
                <Field label="Dorsal">
                  <select
                    className={inputClass}
                    value={reg.bib_status}
                    onChange={(e) => onPatch({ bib_status: e.target.value as RaceRegistration['bib_status'] })}
                  >
                    <option value="pending">Sem dorsal</option>
                    <option value="at_club">{BIB_STATUS_LABELS.at_club.short}</option>
                    <option value="delivered">{BIB_STATUS_LABELS.delivered.short}</option>
                  </select>
                </Field>
              </div>
              <Field label="Número do dorsal">
                <input
                  className={inputClass}
                  value={bib}
                  onChange={(e) => setBib(e.target.value)}
                  onBlur={() => bib !== (reg.bib_number || '') && onPatch({ bib_number: bib.trim() || undefined })}
                />
              </Field>
            </>
          )}
          {canRemove && (
            <Button
              size="sm"
              variant="danger"
              block
              onClick={async () => {
                const ok = await confirmAction({
                  title: `Remover a inscrição de ${reg.athlete_name}?`,
                  details: [
                    reg.bib_status !== 'pending' ? 'O dorsal já foi tratado: confirma com o atleta antes de remover.' : 'O atleta deixa de constar na lista desta prova.',
                  ],
                  confirmLabel: 'Remover inscrição',
                })
                if (ok) withUndo(`Inscrição de ${reg.athlete_name} removida.`, onRemove)
              }}
            >
              Remover inscrição
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Admin: inscrever qualquer atleta ou criança
// ---------------------------------------------------------------------------
const AdminEnroll: React.FC<{ race: Race; raceRegs: RaceRegistration[]; vehicles: VehicleAllocation[] }> = ({
  race,
  raceRegs,
  vehicles,
}) => {
  const { profiles, youthAthletes, registerForRace } = useApp()
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState('')
  const [pickedDistance, setDistance] = useState('')
  const [pickedTransport, setTransport] = useState<TransportMode>(race.van_available ? 'van_roundtrip' : 'own_transport')
  const [vehicleId, setVehicleId] = useState('')

  const adultsAvailable = profiles.filter((p) => !raceRegs.some((r) => !r.is_dependent && r.athlete_id === p.id))
  const childrenAvailable = race.open_to_children
    ? youthAthletes.filter((c) => c.associated_adult_ids.length > 0 && !raceRegs.some((r) => r.dependent_id === c.id))
    : []
  const isChild = who.startsWith('c:')
  const transport = startingTransport(pickedTransport, isChild)
  // A distância segue o escalão do atleta escolhido; sem certeza, o administrador tem de a escolher
  const person = isChild ? youthAthletes.find((c) => c.id === who.slice(2)) : profiles.find((p) => p.id === who.slice(2))
  const distances = distanceOptions(race, isChild, person?.escalao ?? '', person?.gender)
  const distance = distances.includes(pickedDistance)
    ? pickedDistance
    : person
    ? suggestDistance(distances, race.croqui_starts, person.escalao, person.gender)
    : ''
  const needsDistance = distances.length > 0 && !distance
  const usesVanSeat = race.van_available && Boolean(TRANSPORT_LABELS[transport]?.usesVanSeat)

  const submit = () => {
    if (!who || needsDistance) return
    const selectedVehicleId = usesVanSeat ? vehicleId || undefined : undefined
    if (isChild) {
      const child = youthAthletes.find((c) => c.id === who.slice(2))
      const guardian = profiles.find((p) => p.id === child?.associated_adult_ids[0])
      if (!child || !guardian) return
      registerForRace({
        race_id: race.id,
        athlete_id: guardian.id,
        athlete_name: child.name,
        is_dependent: true,
        dependent_id: child.id,
        parent_name: guardian.name,
        escalao: child.escalao,
        distance,
        transport_mode: transport,
        vehicle_id: selectedVehicleId,
      })
    } else {
      const p = profiles.find((x) => x.id === who.slice(2))
      if (!p) return
      registerForRace({
        race_id: race.id,
        athlete_id: p.id,
        athlete_name: p.name,
        is_dependent: false,
        escalao: p.escalao,
        distance,
        transport_mode: transport,
        vehicle_id: selectedVehicleId,
      })
    }
    setWho('')
    setVehicleId('')
    setOpen(false)
  }

  if (!open) {
    return (
      <Button block variant="secondary" onClick={() => setOpen(true)}>
        <UserPlus className="w-4 h-4" aria-hidden="true" /> Inscrever atleta
      </Button>
    )
  }

  return (
    <div className="card-raised p-4 space-y-3">
      <Field label="Atleta">
        <select
          className={inputClass}
          value={who}
          onChange={(e) => {
            setWho(e.target.value)
            setDistance('')
          }}
        >
          <option value="">Escolher…</option>
          <optgroup label="Adultos">
            {adultsAvailable.map((p) => (
              <option key={p.id} value={`a:${p.id}`}>
                {p.name}
              </option>
            ))}
          </optgroup>
          {childrenAvailable.length > 0 && (
            <optgroup label="Crianças">
              {childrenAvailable.map((c) => (
                <option key={c.id} value={`c:${c.id}`}>
                  {c.name} ({c.escalao})
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Field>
      <div className="grid gap-3 lg:grid-cols-2">
        {person && (
          <DistanceField options={distances} value={distance} onChange={setDistance} starts={race.croqui_starts} escalao={person.escalao} gender={person.gender} />
        )}
        <Field label="Transporte">
          <select className={inputClass} value={transport} onChange={(e) => setTransport(e.target.value as TransportMode)}>
            {transportOptions(race, isChild).map((t) => (
              <option key={t} value={t}>
                {TRANSPORT_LABELS[t].short}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {usesVanSeat && vehicles.length > 0 && (
        <VehicleSelectField vehicles={vehicles} value={vehicleId} onChange={setVehicleId} />
      )}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!who || needsDistance} onClick={submit}>
          Inscrever
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Fechar
        </Button>
      </div>
    </div>
  )
}
