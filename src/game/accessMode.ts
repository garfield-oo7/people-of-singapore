import { supabase } from '@/lib/supabase'

export const accessParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
/** Preview mode: nothing is stored, charged or emailed; every screen is reachable. */
export const GATE_MOCK = !!accessParams?.has('gatepreview')
export const guestOnly = !supabase && !GATE_MOCK
