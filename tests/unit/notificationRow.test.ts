import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lib/supabaseClient', () => ({ supabase: {}, isSupabaseConfigured: false }))

describe('comunicado ↔ linha da base de dados', () => {
  it('grava e lê related_event_id (e null quando não há)', async () => {
    const { toNotificationRow, fromNotificationRow } = await import('../../src/services/supabaseSyncService')
    const n = {
      id: 'n1', title: 'Novo treino: X', message: '2026-12-13 às 09:00', type: 'general' as const,
      related_event_id: 'evt-1', created_by_name: 'Admin', created_at: '2026-12-11T10:00:00Z', read_by: [],
    }
    const row = toNotificationRow(n)
    expect(row.related_event_id).toBe('evt-1')
    expect(row.related_race_id).toBeNull()
    expect(fromNotificationRow(row).related_event_id).toBe('evt-1')
    expect(toNotificationRow({ ...n, related_event_id: undefined }).related_event_id).toBeNull()
    expect(fromNotificationRow({ ...row, related_event_id: null }).related_event_id).toBeUndefined()
  })
})
