import nodemailer from 'nodemailer'

const PURPOSE_LABELS = {
  two_factor: 'التحقق الثنائي لتسجيل الدخول (2FA)',
  password_change: 'تغيير كلمة المرور',
  password_reset: 'إعادة تعيين كلمة المرور',
  enable_2fa: 'تفعيل المصادقة الثنائية (2FA)',
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' })
  }

  try {
    const {
      email = '',
      code = '',
      purpose = 'two_factor',
      channel = 'email',
      telegramChatId = '',
      phone = '',
    } = req.body || {}

    if (!code || String(code).length !== 6) {
      return res
        .status(400)
        .json({ ok: false, error: 'Invalid 6-digit OTP code' })
    }

    const purposeText = PURPOSE_LABELS[purpose] || 'التحقق الأمني'

    // 1. Email delivery via Gmail SMTP (nodemailer)
    if (channel === 'email') {
      const smtpUser = process.env.SMTP_USER
      const smtpPass = process.env.SMTP_PASS

      if (!smtpUser || !smtpPass) {
        return res.status(200).json({
          ok: true,
          simulated: true,
          channel: 'email',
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

      return res.status(200).json({ ok: true, simulated: false, channel: 'email' })
    }

    // 2. Telegram Bot delivery
    if (channel === 'telegram') {
      const botToken = process.env.TELEGRAM_BOT_TOKEN

      if (!botToken || !telegramChatId) {
        return res.status(200).json({
          ok: true,
          simulated: true,
          channel: 'telegram',
          message:
            'TELEGRAM_BOT_TOKEN or chat ID not configured; OTP stored for demo verification.',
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
            chat_id: telegramChatId,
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
        .json({ ok: true, simulated: false, channel: 'telegram' })
    }

    // 3. SMS / fallback channel (simulated unless external SMS gateway is wired)
    return res.status(200).json({
      ok: true,
      simulated: true,
      channel,
      phone: phone || null,
      message: 'OTP generated and stored for verification.',
    })
  } catch (err) {
    console.error('send-otp error:', err)
    return res.status(500).json({ ok: false, error: 'Internal Server Error' })
  }
}
