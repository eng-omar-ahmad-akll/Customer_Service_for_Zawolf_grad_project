import { createClient } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim()
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim()

export const N8N_INTAKE_WEBHOOK = (
  import.meta.env.VITE_N8N_INTAKE_WEBHOOK || ''
).trim()

const lowerUrl = supabaseUrl.toLowerCase()
const lowerKey = supabaseAnonKey.toLowerCase()

export const isSupabaseConfigured = Boolean(
  supabaseUrl.startsWith('https://') &&
    !lowerUrl.includes('your_project') &&
    !lowerUrl.includes('your-project-ref') &&
    !lowerUrl.includes('placeholder') &&
    supabaseAnonKey.length > 20 &&
    !lowerKey.includes('your_anon') &&
    !lowerKey.includes('your-supabase-anon-key') &&
    !lowerKey.includes('placeholder')
)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null
