import { createClient } from '@supabase/supabase-js'
import { verifyOtpToken, decodeOtpToken } from './_otpCrypto.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const {
      email = '',
      telegramUsername = '',
      otpCode = '',
      otpToken = '',
      newPassword = '',
    } = req.body || {}
    const rawEmail = String(email).trim().toLowerCase()
    const isTgIdent = rawEmail.startsWith('@') || (rawEmail && !rawEmail.includes('@'))
    let cleanEmail = !isTgIdent ? rawEmail : ''
    const cleanTelegramUsername = String(
      telegramUsername || (isTgIdent ? rawEmail : '')
    )
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
    const cleanCode = String(otpCode).trim()

    if ((!cleanEmail && !cleanTelegramUsername) || !/^\d{6}$/.test(cleanCode) || String(newPassword).length < 6) {
      return res.status(400).json({
        ok: false,
        error: 'يرجى إدخال البريد الإلكتروني (أو اسم مستخدم تليجرام) ورمز تحقق من 6 أرقام وكلمة مرور (6 أحرف على الأقل).',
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

    // Resolve user id / email from public.users if telegramUsername was provided
    let resolvedUserId = null
    if (cleanTelegramUsername && !cleanEmail) {
      const { data: userByTg } = await supabaseAdmin
        .from('users')
        .select('id, email, telegram_chat_id')
        .ilike('telegram_username', cleanTelegramUsername)
        .maybeSingle()
      if (userByTg) {
        resolvedUserId = userByTg.id
        if (userByTg.email) cleanEmail = userByTg.email.toLowerCase()
      }
    }

    // 1. Verify OTP via HMAC otpToken OR public.otp_codes
    let verified = verifyOtpToken({
      otpToken,
      code: cleanCode,
      purpose: 'password_reset',
    })

    if (verified && !cleanEmail) {
      const tokenPayload = decodeOtpToken(otpToken)
      if (tokenPayload?.identifier && tokenPayload.identifier.includes('@')) {
        cleanEmail = tokenPayload.identifier.toLowerCase()
      }
    }

    if (!verified) {
      const nowIso = new Date().toISOString()
      let otpQuery = supabaseAdmin
        .from('otp_codes')
        .select('*')
        .eq('code', cleanCode)
        .eq('purpose', 'password_reset')
        .eq('used', false)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)

      if (cleanEmail && cleanEmail.includes('@')) {
        otpQuery = otpQuery.eq('email', cleanEmail)
      }

      const { data: otpRows, error: otpErr } = await otpQuery

      if (otpErr) {
        return res.status(500).json({ ok: false, error: otpErr.message })
      }

      if (otpRows && otpRows.length > 0) {
        verified = true
        await supabaseAdmin
          .from('otp_codes')
          .update({ used: true })
          .eq('id', otpRows[0].id)
      }
    }

    if (!verified) {
      return res.status(400).json({
        ok: false,
        error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.',
      })
    }

    // 3. Look up user by resolvedUserId, email, or user_metadata.telegram_username
    let targetUserId = resolvedUserId
    if (!targetUserId) {
      const { data: listData, error: listErr } =
        await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 })

      if (listErr) {
        return res.status(500).json({ ok: false, error: listErr.message })
      }

      const matchedUser = (listData?.users || []).find((u) => {
        const uEmail = (u.email || '').toLowerCase()
        const uTg = String(u.user_metadata?.telegram_username || '')
          .trim()
          .replace(/^@+/, '')
          .toLowerCase()
        return (
          (cleanEmail && uEmail === cleanEmail) ||
          (cleanTelegramUsername && uTg === cleanTelegramUsername)
        )
      })

      if (matchedUser) {
        targetUserId = matchedUser.id
      }
    }

    if (!targetUserId) {
      return res.status(404).json({
        ok: false,
        error:
          'لم يتم العثور على حساب مسجل بهذا البريد الإلكتروني أو اسم مستخدم تليجرام.',
      })
    }

    // 4. Update password directly via Admin API (zero Supabase built-in emails)
    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
      targetUserId,
      { password: String(newPassword) }
    )

    if (updateErr) {
      return res.status(500).json({ ok: false, error: updateErr.message })
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('reset-password error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
