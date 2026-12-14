import nodemailer from 'nodemailer'
import { createClient } from '@supabase/supabase-js'
import { createOtpToken, verifyOtpToken } from './_otpCrypto.js'

const PURPOSE_LABELS = {
  two_factor: 'التحقق الثنائي لتسجيل الدخول (2FA)',
  password_change: 'تغيير كلمة المرور',
  password_reset: 'إعادة تعيين كلمة المرور',
  enable_2fa: 'تفعيل المصادقة الثنائية (2FA)',
  telegram_link: 'ربط وتوثيق حساب تليجرام',
  email_change: 'تغيير البريد الإلكتروني',
}

async function lookupTelegramChatId({ email, telegramUsername }) {
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim()
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!supabaseUrl || !serviceKey) return null

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const rawEmailOrUser = String(email || '').trim()
  const derivedTg =
    telegramUsername ||
    (rawEmailOrUser.startsWith('@') || !rawEmailOrUser.includes('@')
      ? rawEmailOrUser
      : '')

  if (derivedTg) {
    const cleanUname = String(derivedTg).trim().replace(/^@+/, '').toLowerCase()
    if (cleanUname) {
      const { data } = await supabaseAdmin
        .from('users')
        .select('telegram_chat_id, telegram_verified')
        .ilike('telegram_username', cleanUname)
        .maybeSingle()
      if (data?.telegram_verified && data?.telegram_chat_id) {
        return String(data.telegram_chat_id)
      }
    }
  }

  if (rawEmailOrUser && rawEmailOrUser.includes('@') && !rawEmailOrUser.startsWith('@')) {
    const { data } = await supabaseAdmin
      .from('users')
      .select('telegram_chat_id, telegram_verified')
      .ilike('email', rawEmailOrUser)
      .maybeSingle()
    if (data?.telegram_verified && data?.telegram_chat_id) {
      return String(data.telegram_chat_id)
    }
  }

  return null
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const body = req.body || {}
    if (body.action === 'verify') {
      const cleanCode = String(body.code || body.otpCode || '').trim()
      const purpose = String(body.purpose || 'two_factor').trim()
      const otpToken = String(body.otpToken || '').trim()

      if (!/^\d{6}$/.test(cleanCode)) {
        return res.status(400).json({
          ok: false,
          error: 'يرجى إدخال رمز تحقق مكون من 6 أرقام.',
        })
      }

      if (verifyOtpToken({ otpToken, code: cleanCode, purpose })) {
        return res.status(200).json({ ok: true })
      }

      return res.status(400).json({
        ok: false,
        error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.',
      })
    }

    const {
      email = '',
      code = '',
      purpose = 'two_factor',
      channel = 'email',
      telegramChatId = '',
      telegramUsername = '',
    } = body

    if (!code || String(code).length !== 6) {
      return res
        .status(400)
        .json({ ok: false, error: 'Invalid 6-digit OTP code' })
    }

    if (channel !== 'email' && channel !== 'telegram') {
      return res.status(400).json({
        ok: false,
        error: 'Unsupported channel. Only email and telegram are supported.',
      })
    }

    const purposeText = PURPOSE_LABELS[purpose] || 'التحقق الأمني'
    const otpToken = createOtpToken({
      identifier: email || telegramUsername || telegramChatId,
      code,
      purpose,
    })

    // 1. Email delivery via Gmail SMTP (nodemailer)
    if (channel === 'email') {
      const smtpUser = (process.env.SMTP_USER || '').trim()
      const smtpPass = (process.env.SMTP_PASS || '').trim()

      if (!smtpUser || !smtpPass) {
        return res.status(200).json({
          ok: true,
          simulated: true,
          channel: 'email',
          otpToken,
          message: 'SMTP credentials not configured; OTP stored for demo verification.',
        })
      }

      if (!email) {
        return res.status(400).json({ ok: false, error: 'Email is required' })
      }

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      })

      const html = `
        <div dir="rtl" style="font-family: Arial, Tahoma, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8fafc; border-radius: 16px; border: 1px solid #e2e8f0;">
          <div style="background: #0f172a; color: #ffffff; padding: 16px 20px; border-radius: 12px; text-align: center;">
            <h2 style="margin: 0; font-size: 20px;">وصلنا Resolve | Waselna</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #34d399;">منصة حلول العملاء الذكية</p>
          </div>
          <div style="padding: 20px 8px; color: #1e293b;">
            <p style="font-size: 14px; margin-bottom: 12px;">مرحباً،</p>
            <p style="font-size: 14px; line-height: 1.6;">رمز التحقق الخاص بعملية <strong>${purposeText}</strong> هو:</p>
            <div style="margin: 20px 0; padding: 16px; background: #ffffff; border: 2px dashed #10b981; border-radius: 12px; text-align: center; font-size: 30px; font-weight: 800; letter-spacing: 8px; color: #0f172a; font-family: monospace;">
              ${code}
            </div>
            <p style="font-size: 12px; color: #64748b;">هذا الرمز صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.</p>
          </div>
        </div>
      `

      await transporter.sendMail({
        from: `"Waselna Resolve Security" <${smtpUser}>`,
        to: email,
        subject: `رمز التحقق (${code}) - وصلنا Resolve`,
        html,
      })

      return res
        .status(200)
        .json({ ok: true, simulated: false, channel: 'email', otpToken })
    }

    // 2. Telegram Bot delivery
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim()
    let resolvedChatId = String(telegramChatId || '').trim()

    if (!resolvedChatId) {
      resolvedChatId =
        (await lookupTelegramChatId({ email, telegramUsername })) || ''
    }

    if (!botToken) {
      return res.status(200).json({
        ok: true,
        simulated: true,
        channel: 'telegram',
        otpToken,
        message: 'TELEGRAM_BOT_TOKEN not configured; OTP stored for demo verification.',
      })
    }

    if (!resolvedChatId) {
      return res.status(400).json({
        ok: false,
        error: 'حساب تليجرام غير موثق بعد. يرجى ربط وتوثيق @username أولاً.',
      })
    }

    const text = [
      `🔐 *وصلنا Resolve — رمز التحقق الأمني*`,
      `الغرض: ${purposeText}`,
      `الرمز: \`${code}\``,
      `صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.`,
    ].join('\n')

    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: resolvedChatId,
          text,
          parse_mode: 'Markdown',
        }),
      }
    )

    if (!tgRes.ok) {
      const errBody = await tgRes.text()
      return res.status(502).json({
        ok: false,
        error: `Telegram API error: ${errBody}`,
      })
    }

    return res
      .status(200)
      .json({ ok: true, simulated: false, channel: 'telegram', otpToken })
  } catch (err) {
    console.error('send-otp error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
