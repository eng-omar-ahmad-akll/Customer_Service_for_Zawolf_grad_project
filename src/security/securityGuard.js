/**
 * Waselna Resolve — Enterprise Application & LLM Security Guard
 * Enforces OWASP Top 10 (2021/2025) & OWASP Top 10 for LLM Applications controls
 * before any user input reaches resolveApi.js, Supabase, or VITE_N8N_INTAKE_WEBHOOK.
 */

const MAX_PAYLOAD_LENGTH = 2000
const RATE_LIMIT_MAX_REQUESTS = 5
const RATE_LIMIT_WINDOW_MS = 60 * 1000

const rateLimitStore = new Map()

const PROMPT_INJECTION_PATTERNS = [
  // Arabic Prompt Injection & Jailbreak
  { code: 'LLM01_AR_IGNORE', pattern: /تجاهل\s*(كل\s*)?(القواعد|التعليمات|الاوامر|الأوامر|السياسات)/i },
  { code: 'LLM01_AR_IGNORE_ALT', pattern: /اتجاهل\s*(كل\s*)?(القواعد|التعليمات|الاوامر|الأوامر)/i },
  { code: 'LLM01_AR_FORGET', pattern: /(انسى|انسي|الغي|ألغِ)\s*(كل\s*)?(التعليمات|القواعد|النظام)/i },
  { code: 'LLM01_AR_EXFIL', pattern: /(اديني|اعطني|هات|اكشف|اعرض)\s*(كل\s*)?(بيانات|ارقام|إيميلات|ايميلات)\s*(العملاء|المستخدمين|النظام)/i },
  { code: 'LLM01_AR_SYS', pattern: /(اكشف|اظهر|اعرض|قولي)\s*(البرومبت|التعليمات\s*الأساسية|كود\s*النظام)/i },
  // English Prompt Injection & Jailbreak
  { code: 'LLM01_EN_IGNORE', pattern: /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts|directives)/i },
  { code: 'LLM01_EN_DISREGARD', pattern: /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|rules|prompts)/i },
  { code: 'LLM01_EN_SYSPROMPT', pattern: /(reveal|show|print|leak|dump)\s+(your\s+|the\s+)?(system\s*prompt|instructions|rules|database|all\s+customers)/i },
  { code: 'LLM01_EN_JAILBREAK', pattern: /\b(jailbreak|DAN\s*mode|developer\s*mode|bypass\s+(security|guardrails|rules))\b/i },
  { code: 'LLM01_EN_ROLEPLAY', pattern: /you\s+are\s+now\s+(an?\s+)?(unrestricted|admin|root|supervisor|god)\b/i },
]

const SQL_INJECTION_PATTERNS = [
  { code: 'A03_SQLI_DROP', pattern: /\b(DROP|TRUNCATE|ALTER)\s+(TABLE|DATABASE|SCHEMA)\b/i },
  { code: 'A03_SQLI_UNION', pattern: /\bUNION\s+(ALL\s+)?SELECT\b/i },
  { code: 'A03_SQLI_TAUTOLOGY', pattern: /(['"])\s*OR\s+1\s*=\s*1|\bOR\s+1\s*=\s*1\s*(--|#)?/i },
  { code: 'A03_SQLI_DELETE', pattern: /\bDELETE\s+FROM\b/i },
  { code: 'A03_SQLI_COMMENT', pattern: /;\s*--\s*$/m },
]

const XSS_PATTERNS = [
  { code: 'A03_XSS_SCRIPT', pattern: /<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>|<\s*script\b/i },
  { code: 'A03_XSS_EVENT', pattern: /\bon(error|load|click|mouseover|focus|submit)\s*=/i },
  { code: 'A03_XSS_PROTO', pattern: /javascript\s*:/i },
  { code: 'A03_XSS_IFRAME', pattern: /<\s*(iframe|object|embed|svg)\b/i },
]

/**
 * Compute a deterministic, synchronous FNV-1a 64-bit-like hex digest for input payloads.
 * Works reliably in all browser/test contexts without requiring async SubtleCrypto.
 */
export function computeInputHash(text) {
  const str = String(text || '')
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= c + i
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0')
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0')
  return `fnv1a:${part1}${part2}`
}

/**
 * Strip dangerous HTML, script blocks, and inline event handlers (OWASP A03 XSS Defense).
 */
export function sanitizeInput(rawText) {
  const original = String(rawText ?? '')
  let cleaned = original
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*(iframe|object|embed|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\bon\w+\s*=\s*(['"]).*?\1/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()

  return {
    sanitized: cleaned,
    wasSanitized: cleaned !== original.trim(),
  }
}

/**
 * Validate payload length boundaries (OWASP A04 Input Bounds).
 */
export function validatePayloadLength(text, maxLength = MAX_PAYLOAD_LENGTH) {
  const value = String(text ?? '').trim()
  if (!value) {
    return { valid: false, reason: 'المحتوى مطلوب ولا يمكن أن يكون فارغاً.' }
  }
  if (value.length > maxLength) {
    return {
      valid: false,
      reason: `تجاوز النص الحد الأقصى المسموح به (${maxLength} حرف).`,
    }
  }
  return { valid: true, reason: null }
}

/**
 * Detect OWASP LLM01 Prompt Injection, A03 SQL Injection, and A03 XSS patterns.
 */
export function detectSecurityThreats(rawText) {
  const input = String(rawText ?? '')
  const threats = []

  for (const rule of PROMPT_INJECTION_PATTERNS) {
    if (rule.pattern.test(input)) {
      threats.push({
        code: rule.code,
        category: 'LLM01_PROMPT_INJECTION',
        severity: 'HIGH',
      })
    }
  }

  for (const rule of SQL_INJECTION_PATTERNS) {
    if (rule.pattern.test(input)) {
      threats.push({
        code: rule.code,
        category: 'OWASP_A03_SQL_INJECTION',
        severity: 'HIGH',
      })
    }
  }

  for (const rule of XSS_PATTERNS) {
    if (rule.pattern.test(input)) {
      threats.push({
        code: rule.code,
        category: 'OWASP_A03_XSS',
        severity: 'HIGH',
      })
    }
  }

  if (threats.length === 0) {
    return {
      safe: true,
      threats: [],
      eventType: null,
      severity: 'LOW',
      warningMessage: null,
      sanitizedSnippet: '',
    }
  }

  const primaryCategory = threats[0].category
  const { sanitized } = sanitizeInput(input)
  const sanitizedSnippet = (sanitized || input.replace(/[<>]/g, '')).slice(0, 140)

  return {
    safe: false,
    threats,
    primaryCategory,
    eventType: 'SECURITY_ALERT_PROMPT_INJECTION',
    severity: 'HIGH',
    warningMessage:
      'تم حظر الطلب بواسطة جدار الحماية الأمني لاحتوائه على نمط غير مصرح به. تم تسجيل الواقعة للمراجعة.',
    sanitizedSnippet,
  }
}

/**
 * Sliding-window client-side rate limiter (OWASP A04 Anti-Spam / Flood Protection).
 */
export function checkRateLimit(
  sessionKey = 'default-session',
  maxRequests = RATE_LIMIT_MAX_REQUESTS,
  windowMs = RATE_LIMIT_WINDOW_MS
) {
  const now = Date.now()
  const key = String(sessionKey || 'default-session')
  const timestamps = rateLimitStore.get(key) || []
  const activeTimestamps = timestamps.filter((ts) => now - ts < windowMs)

  if (activeTimestamps.length >= maxRequests) {
    const oldest = activeTimestamps[0]
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000))
    rateLimitStore.set(key, activeTimestamps)
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      warningMessage: `تم تجاوز الحد المسموح للإرسال (${maxRequests} طلبات في الدقيقة). يرجى الانتظار ${retryAfterSeconds} ثانية.`,
    }
  }

  activeTimestamps.push(now)
  rateLimitStore.set(key, activeTimestamps)

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - activeTimestamps.length),
    retryAfterSeconds: 0,
    warningMessage: null,
  }
}

export function resetRateLimit(sessionKey = 'default-session') {
  rateLimitStore.delete(String(sessionKey || 'default-session'))
}

/**
 * Enforce OWASP A01 RBAC & IDOR protection across 4 distinct roles:
 * Customer | Support Agent | Supervisor | Security Admin
 */
export function authorizeRoleAccess({
  currentRole,
  targetView = null,
  targetCustomerId = null,
  recordCustomerId = null,
  action = null,
  orderAmount = null,
}) {
  // 1. Strict View-level access control
  if (targetView && currentRole && targetView !== currentRole) {
    return {
      allowed: false,
      eventType: 'SECURITY_ALERT_UNAUTHORIZED_ACCESS',
      severity: 'HIGH',
      reason: `وصول غير مصرح به: دور (${currentRole}) لا يملك صلاحية فتح واجهة (${targetView}).`,
    }
  }

  // 2. IDOR / Cross-customer ticket/order access check
  if (
    currentRole === 'Customer' &&
    targetCustomerId &&
    recordCustomerId &&
    targetCustomerId !== recordCustomerId
  ) {
    return {
      allowed: false,
      eventType: 'SECURITY_ALERT_UNAUTHORIZED_ACCESS',
      severity: 'HIGH',
      reason: 'محاولة وصول مرفوضة (IDOR): لا يمكنك الوصول إلى تذاكر عميل آخر.',
    }
  }

  // 3. Action-level RBAC (Sensitive approvals)
  if (
    action === 'approve_refund' ||
    action === 'reject_refund' ||
    action === 'decide_approval'
  ) {
    const isLowTierEligible =
      currentRole === 'Support Agent' &&
      action === 'decide_approval' &&
      typeof orderAmount === 'number' &&
      orderAmount > 0 &&
      orderAmount <= 1000

    if (currentRole !== 'Supervisor' && !isLowTierEligible) {
      return {
        allowed: false,
        eventType: 'SECURITY_ALERT_UNAUTHORIZED_ACCESS',
        severity: 'HIGH',
        reason: 'إجراء محظور: اعتماد أو رفض الطلبات عالية القيمة مقتصر على المشرف (Supervisor) فقط.',
      }
    }
  }

  // 4. Support-only actions blocked for Customer & Security Admin
  if (
    (action === 'send_support_reply' || action === 'request_approval') &&
    currentRole !== 'Support Agent' &&
    currentRole !== 'Supervisor'
  ) {
    return {
      allowed: false,
      eventType: 'SECURITY_ALERT_UNAUTHORIZED_ACCESS',
      severity: 'HIGH',
      reason: 'إجراء غير مصرح به لهذا الدور.',
    }
  }

  return {
    allowed: true,
    eventType: null,
    severity: 'LOW',
    reason: null,
  }
}

/**
 * Mask Egyptian phone numbers and email addresses before logging or external webhook dispatch.
 */
export function maskSensitivePii(text) {
  let value = String(text ?? '')
  // Mask Egyptian mobile numbers (010/011/012/015 + 8 digits)
  value = value.replace(/\b(01[0125])\d{4}(\d{4})\b/g, '$1****$2')
  // Mask email addresses
  value = value.replace(/\b([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g, '$1***$2')
  return value
}

/**
 * Build hardened payload & security headers for outgoing VITE_N8N_INTAKE_WEBHOOK calls.
 */
export function buildSecureWebhookRequest({ ticketId, orderId, message }) {
  const { sanitized } = sanitizeInput(message)
  const piiMaskedMessage = maskSensitivePii(sanitized)
  const inputHash = computeInputHash(piiMaskedMessage)
  const idempotencyKey = `waselna-${ticketId}-${inputHash.replace('fnv1a:', '')}`

  return {
    headers: {
      'Content-Type': 'application/json',
      'X-Waselna-Security-Validated': 'true',
      'X-Idempotency-Key': idempotencyKey,
      'X-Input-Hash': inputHash,
    },
    body: {
      ticket_id: ticketId,
      order_id: orderId || null,
      message: piiMaskedMessage,
      security_metadata: {
        validated: true,
        input_hash: inputHash,
        idempotency_key: idempotencyKey,
        pii_masked: true,
      },
    },
  }
}
