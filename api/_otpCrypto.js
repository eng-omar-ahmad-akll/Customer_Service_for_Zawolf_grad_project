import crypto from 'node:crypto'

export function getOtpSecret() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.TELEGRAM_BOT_TOKEN ||
    'waselna-resolve-otp-secret-2026'
  )
}

export function createOtpToken({
  identifier = '',
  code,
  purpose,
  ttlMs = 10 * 60 * 1000,
}) {
  const payload = {
    identifier: String(identifier || '').trim().toLowerCase(),
    code: String(code || '').trim(),
    purpose: String(purpose || '').trim(),
    exp: Date.now() + ttlMs,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  )
  const signature = crypto
    .createHmac('sha256', getOtpSecret())
    .update(encoded)
    .digest('base64url')

  return `${encoded}.${signature}`
}

export function verifyOtpToken({ otpToken, code, purpose }) {
  if (!otpToken || typeof otpToken !== 'string' || !otpToken.includes('.')) {
    return false
  }
  const [encoded, signature] = otpToken.split('.')
  if (!encoded || !signature) return false

  const expectedSig = crypto
    .createHmac('sha256', getOtpSecret())
    .update(encoded)
    .digest('base64url')

  const sigBuf = Buffer.from(signature, 'utf8')
  const expBuf = Buffer.from(expectedSig, 'utf8')
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    )
    if (!payload || Date.now() >= Number(payload.exp || 0)) {
      return false
    }
    if (String(code || '').trim() !== String(payload.code || '').trim()) {
      return false
    }
    if (purpose && payload.purpose !== purpose) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export function decodeOtpToken(otpToken) {
  if (!otpToken || typeof otpToken !== 'string' || !otpToken.includes('.')) {
    return null
  }
  try {
    const [encoded] = otpToken.split('.')
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}
