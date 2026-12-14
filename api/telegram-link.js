import { createClient } from '@supabase/supabase-js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const { email = '', telegramUsername = '', userId = null } = req.body || {}
    const cleanUsername = String(telegramUsername)
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
    const cleanEmail = String(email).trim().toLowerCase()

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
      return res.status(200).json({
        ok: true,
        simulated: true,
        chatId: `sim-${cleanUsername}`,
        botUsername: 'omars_team_waselna_resolve_otp_bot',
        code,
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
    const supabaseUrl = (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      ''
    ).trim()
    const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()

    if (supabaseUrl && serviceKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      await supabaseAdmin.from('otp_codes').insert({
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

    return res.status(200).json({
      ok: true,
      simulated: false,
      chatId: matchedChatId,
      botUsername,
    })
  } catch (err) {
    console.error('telegram-link error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
