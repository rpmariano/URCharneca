import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { TeamMember } from '../utils/teamDirectory'

/**
 * Lista da equipa para qualquer membro com conta (função `team_directory`: só nome, escalão, dorsais, foto,
 * telefone dos adultos e responsáveis das crianças). `null` em modo de demonstração (usa-se os dados locais).
 */
export async function fetchTeamDirectory(): Promise<TeamMember[] | null> {
  if (!isSupabaseConfigured) return null
  const { data, error } = await supabase.rpc('team_directory')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}
