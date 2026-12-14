import { createClient } from '@supabase/supabase-js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const {
      userId = '',
      oldEmail = '',
      newEmail = '',
      otpCode = '',
      actorRole = 'Customer',
      actorName = '',
    } = req.body || {}

    const cleanNewEmail = String(newEmail).trim().toLowerCase()
    const cleanOldEmail = String(oldEmail).trim().toLowerCase()
    const cleanCode = String(otpCode).trim()

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!userId || !emailRegex.test(cleanNewEmail) || !/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({
        ok: false,
        error: 'يرجى إدخال بريد إلكتروني صحيح ورمز تحقق مكون من 6 أرقام.',
      })
    }

    if (cleanNewEmail === cleanOldEmail) {
      return res.status(400).json({
        ok: false,
        error: 'البريد الإلكتروني الجديد مطابق للبريد الحالي.',
      })
    }

    const supabaseUrl = (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      ''
    ).trim()
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()

    if (!supabaseUrl || !serviceRoleKey) {
      return res.status(503).json({
        ok: false,
        simulated: true,
        error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.',
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // 1. Check that newEmail is not already registered in public.users
    const { data: existingUser } = await supabaseAdmin
      .from('users')
      .select('id')
      .ilike('email', cleanNewEmail)
      .neq('id', userId)
      .maybeSingle()

    if (existingUser) {
      return res.status(409).json({
        ok: false,
        error: 'هذا البريد الإلكتروني مسجل بالفعل لحساب آخر.',
      })
    }

    // 2. Verify OTP in public.otp_codes
    const nowIso = new Date().toISOString()
    const { data: otpRows, error: otpErr } = await supabaseAdmin
      .from('otp_codes')
      .select('*')
      .eq('code', cleanCode)
      .eq('purpose', 'email_change')
      .eq('used', false)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(10)

    if (otpErr) {
      return res.status(500).json({ ok: false, error: otpErr.message })
    }

    const matchedOtp = (otpRows || []).find(
      (row) =>
        (row.email || '').toLowerCase() === cleanNewEmail ||
        row.user_id === userId
    )

    if (!matchedOtp) {
      return res.status(400).json({
        ok: false,
        error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.',
      })
    }

    // 3. Mark OTP as used
    await supabaseAdmin
      .from('otp_codes')
      .update({ used: true })
      .eq('id', matchedOtp.id)

    // 4. Update email directly in Supabase Auth (bypasses built-in confirmation rate limits)
    const { error: authUpdateErr } =
      await supabaseAdmin.auth.admin.updateUserById(userId, {
        email: cleanNewEmail,
        email_confirm: true,
      })

    if (authUpdateErr) {
      return res.status(500).json({ ok: false, error: authUpdateErr.message })
    }

    // 5. Update public.users email
    await supabaseAdmin
      .from('users')
      .update({ email: cleanNewEmail })
      .eq('id', userId)

    // 6. Insert audit log record
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: actorRole || 'Customer',
      actor_id: String(userId),
      event: 'EMAIL_CHANGED',
      before_json: { email: cleanOldEmail || null },
      after_json: {
        email: cleanNewEmail,
        actor_name: actorName || cleanNewEmail,
      },
    })

    return res.status(200).json({ ok: true, newEmail: cleanNewEmail })
  } catch (err) {
    console.error('change-email error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
