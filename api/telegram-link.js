import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

function getSupabaseClient() {
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim()
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim()

  if (!supabaseUrl || !key) return null
  return createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function getSigningSecret() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.TELEGRAM_BOT_TOKEN ||
    'waselna-telegram-link-secret'
  )
}

function signVerificationToken({ username, chatId, code, expiresAt }) {
  const payload = `${username}|${chatId}|${code}|${expiresAt}`
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex')
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const body = req.body || {}
    const action = body.action === 'verify' ? 'verify' : 'send'
    const cleanUsername = String(body.telegramUsername || '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
    const cleanEmail = String(body.email || '').trim().toLowerCase()
    const userId = body.userId || null

    const supabaseClient = getSupabaseClient()

    // -----------------------------------------------------------------------
    // ACTION: VERIFY 6-digit Telegram Link Code
    // -----------------------------------------------------------------------
    if (action === 'verify') {
      const cleanCode = String(body.code || '').trim()
      const chatId = String(body.chatId || '').trim()
      const verificationToken = String(body.verificationToken || '').trim()
      const expiresAt = String(body.expiresAt || '').trim()

      if (!/^\d{6}$/.test(cleanCode)) {
        return res.status(400).json({
          ok: false,
          error: 'يرجى إدخال رمز توثيق مكون من 6 أرقام.',
        })
      }

      const nowIso = new Date().toISOString()
      let verified = false

      // 1. Check public.otp_codes first
      if (supabaseClient) {
        const { data: otpRows } = await supabaseClient
          .from('otp_codes')
          .select('*')
          .eq('code', cleanCode)
          .eq('purpose', 'telegram_link')
          .eq('used', false)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(10)

        if (otpRows && otpRows.length > 0) {
          const tgFallbackEmail = `${cleanUsername}@telegram.local`
          const matchedRow = otpRows.find((row) => {
            const rowEmail = (row.email || '').toLowerCase()
            const matchesEmail =
              (cleanEmail && rowEmail === cleanEmail) ||
              (cleanUsername && rowEmail === tgFallbackEmail)
            const matchesUser = userId && row.user_id === userId
            return matchesEmail || matchesUser || (!cleanEmail && !userId)
          })

          if (matchedRow) {
            verified = true
            await supabaseClient
              .from('otp_codes')
              .update({ used: true })
              .eq('id', matchedRow.id)
          }
        }
      }

      // 2. Fallback: verify signed stateless token if DB insert was skipped/blocked
      if (!verified && verificationToken && expiresAt && expiresAt > nowIso) {
        const expectedToken = signVerificationToken({
          username: cleanUsername,
          chatId,
          code: cleanCode,
          expiresAt,
        })
        if (verificationToken === expectedToken) {
          verified = true
        }
      }

      if (!verified) {
        return res.status(400).json({
          ok: false,
          error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.',
        })
      }

      // 3. Persist verified Telegram fields to public.users
      if (supabaseClient) {
        const updatePayload = {
          telegram_username: cleanUsername,
          telegram_chat_id: chatId || null,
          telegram_verified: true,
        }
        if (userId) {
          await supabaseClient.from('users').update(updatePayload).eq('id', userId)
        } else if (cleanEmail) {
          await supabaseClient
            .from('users')
            .update(updatePayload)
            .ilike('email', cleanEmail)
        }
      }

      return res.status(200).json({
        ok: true,
        telegram_username: cleanUsername,
        telegram_chat_id: chatId,
        telegram_verified: true,
      })
    }

    // -----------------------------------------------------------------------
    // ACTION: SEND 6-digit Telegram Link Code via Bot API
    // -----------------------------------------------------------------------
    if (!cleanUsername) {
      return res.status(400).json({
        ok: false,
        error: 'يرجى إدخال اسم مستخدم تليجرام (@username).',
      })
    }

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim()
    const code = String(Math.floor(100000 + Math.random() * 900000))
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

    // Graceful simulation when TELEGRAM_BOT_TOKEN is not yet set in environment
    if (!botToken) {
      const simChatId = `sim-${cleanUsername}`
      const verificationToken = signVerificationToken({
        username: cleanUsername,
        chatId: simChatId,
        code,
        expiresAt,
      })
      return res.status(200).json({
        ok: true,
        simulated: true,
        chatId: simChatId,
        botUsername: 'omars_team_waselna_resolve_otp_bot',
        code,
        verificationToken,
        expiresAt,
      })
    }

    // 1. Fetch bot username via getMe (with fallback to @omars_team_waselna_resolve_otp_bot)
    let botUsername = 'omars_team_waselna_resolve_otp_bot'
    try {
      const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`)
      const meJson = await meRes.json()
      if (meJson?.ok && meJson?.result?.username) {
        botUsername = meJson.result.username
      }
    } catch {
      // Non-fatal
    }

    // 2. Call getUpdates to locate the user's chat.id by username
    const updatesRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getUpdates?limit=100`
    )
    const updatesJson = await updatesRes.json()

    if (!updatesJson?.ok) {
      return res.status(502).json({
        ok: false,
        botUsername,
        error: 'تعذر الاتصال بخدمة Telegram Bot API.',
      })
    }

    const updates = Array.isArray(updatesJson.result) ? updatesJson.result : []
    let matchedChatId = null

    for (let i = updates.length - 1; i >= 0; i -= 1) {
      const upd = updates[i]
      const msg = upd.message || upd.edited_message || upd.callback_query?.message
      const fromUser =
        upd.message?.from ||
        upd.edited_message?.from ||
        upd.callback_query?.from
      const uname = (fromUser?.username || '').toLowerCase()
      if (uname && uname === cleanUsername && msg?.chat?.id) {
        matchedChatId = String(msg.chat.id)
        break
      }
    }

    if (!matchedChatId) {
      return res.status(200).json({
        ok: false,
        needsStart: true,
        botUsername,
        message:
          'يرجى فتح البوت على تليجرام والضغط على Start أولاً ثم المحاولة مجدداً.',
      })
    }

    // 3. Store verification OTP in public.otp_codes
    if (supabaseClient) {
      await supabaseClient.from('otp_codes').insert({
        user_id: userId || null,
        email: cleanEmail || `${cleanUsername}@telegram.local`,
        code,
        purpose: 'telegram_link',
        channel: 'telegram',
        expires_at: expiresAt,
        used: false,
      })
    }

    // 4. Send 6-digit verification code directly to matchedChatId
    const text = [
      `🔗 *وصلنا Resolve — توثيق حساب تليجرام*`,
      `مرحباً @${cleanUsername}،`,
      `رمز توثيق حسابك هو: \`${code}\``,
      `صالح لمدة 10 دقائق.`,
    ].join('\n')

    const sendRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: matchedChatId,
          text,
          parse_mode: 'Markdown',
        }),
      }
    )

    if (!sendRes.ok) {
      const errText = await sendRes.text()
      return res.status(502).json({
        ok: false,
        botUsername,
        error: `تعذر إرسال الرسالة عبر تليجرام: ${errText}`,
      })
    }

    const verificationToken = signVerificationToken({
      username: cleanUsername,
      chatId: matchedChatId,
      code,
      expiresAt,
    })

    return res.status(200).json({
      ok: true,
      simulated: false,
      chatId: matchedChatId,
      botUsername,
      verificationToken,
      expiresAt,
    })
  } catch (err) {
    console.error('telegram-link error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
