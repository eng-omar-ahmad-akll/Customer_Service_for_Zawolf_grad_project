import { useState, useEffect, useRef } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  X,
  ShieldCheck,
  KeyRound,
  QrCode,
  Copy,
  Check,
  Download,
  Send,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  BadgeCheck,
  Mail,
} from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  requestOtpCode,
  verifyOtpCode,
  getUserSecuritySettings,
  updateUserSecuritySettings,
  requestTelegramLinkOtp,
  confirmTelegramLinkVerification,
  createAuditLog,
} from '../services/resolveApi'

export function ProfileSecurityModal({
  isOpen,
  onClose,
  authUser,
  activeRole,
  onEmailUpdated,
}) {
  const [activeTab, setActiveTab] = useState('security') // 'security' | 'password' | 'qr'
  const [loadingSettings, setLoadingSettings] = useState(false)

  // Telegram Linking & Verification state
  const [telegramUsername, setTelegramUsername] = useState('')
  const [telegramChatId, setTelegramChatId] = useState('')
  const [telegramVerified, setTelegramVerified] = useState(false)
  const [botUsername, setBotUsername] = useState('omars_team_waselna_resolve_otp_bot')
  const [tgLinkCodeSent, setTgLinkCodeSent] = useState(false)
  const [tgLinkCode, setTgLinkCode] = useState('')
  const [tgPendingChatId, setTgPendingChatId] = useState('')
  const [tgOtpToken, setTgOtpToken] = useState('')
  const [tgLinking, setTgLinking] = useState(false)
  const [tgNeedsStart, setTgNeedsStart] = useState(false)

  // 2FA state (Email or Telegram ONLY)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false)
  const [channel, setChannel] = useState('email')
  const [twoFactorOtpSent, setTwoFactorOtpSent] = useState(false)
  const [twoFactorOtpCode, setTwoFactorOtpCode] = useState('')
  const [twoFactorOtpToken, setTwoFactorOtpToken] = useState('')
  const [saving2fa, setSaving2fa] = useState(false)

  // Password change state (Email or Telegram ONLY)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwChannel, setPwChannel] = useState('email')
  const [pwOtpSent, setPwOtpSent] = useState(false)
  const [pwOtpCode, setPwOtpCode] = useState('')
  const [pwOtpToken, setPwOtpToken] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  // Change Email state
  const [showChangeEmail, setShowChangeEmail] = useState(false)
  const [newEmailInput, setNewEmailInput] = useState('')
  const [emailOtpSent, setEmailOtpSent] = useState(false)
  const [emailOtpCode, setEmailOtpCode] = useState('')
  const [emailOtpToken, setEmailOtpToken] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)

  // Feedback & QR copy
  const [feedback, setFeedback] = useState(null)
  const [copiedId, setCopiedId] = useState(false)
  const qrWrapperRef = useRef(null)

  const userId = authUser?.id || ''
  const userName = authUser?.user_metadata?.name || authUser?.email || 'مستخدم'
  const userEmail = authUser?.email || ''
  const userRole = authUser?.user_metadata?.role || activeRole || 'Customer'
  const canShowQr = userRole !== 'Supervisor'

  useEffect(() => {
    if (!isOpen || !userId) return
    setFeedback(null)
    setTwoFactorOtpSent(false)
    setTwoFactorOtpCode('')
    setPwOtpSent(false)
    setPwOtpCode('')
    setTgLinkCodeSent(false)
    setTgLinkCode('')
    setTgNeedsStart(false)
    setShowChangeEmail(false)
    setNewEmailInput('')
    setEmailOtpSent(false)
    setEmailOtpCode('')
    setLoadingSettings(true)
    getUserSecuritySettings(userId)
      .then((cfg) => {
        setTwoFactorEnabled(cfg.two_factor_enabled)
        setChannel(cfg.two_factor_channel === 'telegram' ? 'telegram' : 'email')
        setTelegramChatId(cfg.telegram_chat_id || '')
        setTelegramUsername(cfg.telegram_username || '')
        setTelegramVerified(Boolean(cfg.telegram_verified))
      })
      .finally(() => setLoadingSettings(false))
  }, [isOpen, userId])

  if (!isOpen || !authUser) return null

  const qrPayload = JSON.stringify({
    uid: userId,
    name: userName,
    role: userRole,
    app: 'WaselnaResolve',
  })

  async function handleCopyUid() {
    try {
      await navigator.clipboard.writeText(userId)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 2000)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  function handleDownloadQr() {
    const svg = qrWrapperRef.current?.querySelector('svg')
    if (!svg) return
    const serializer = new XMLSerializer()
    const source = serializer.serializeToString(svg)
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `waselna-id-${userId.slice(0, 8)}.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function handleSendTelegramLinkCode() {
    setFeedback(null)
    setTgNeedsStart(false)
    setTgLinking(true)
    try {
      const res = await requestTelegramLinkOtp({
        userId,
        email: userEmail,
        telegramUsername,
      })
      if (res.botUsername) setBotUsername(res.botUsername)

      if (res.needsStart) {
        setTgNeedsStart(true)
        setFeedback({
          type: 'error',
          text:
            res.message ||
            'يرجى فتح البوت على تليجرام والضغط على Start أولاً ثم المحاولة مجدداً.',
        })
        return
      }

      setTgPendingChatId(res.chatId)
      setTgOtpToken(res.otpToken || '')
      setTgLinkCodeSent(true)
      setFeedback({
        type: 'success',
        text: res.simulated
          ? `وضع المحاكاة: كود توثيق تليجرام هو (${res.code}). أدخله أدناه لإتمام الربط.`
          : 'تم إرسال كود التوثيق إلى حسابك على تليجرام! أدخله أدناه.',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setTgLinking(false)
    }
  }

  async function handleVerifyTelegramLink(e) {
    e.preventDefault()
    setFeedback(null)
    setTgLinking(true)
    try {
      const updated = await confirmTelegramLinkVerification({
        userId,
        email: userEmail,
        code: tgLinkCode,
        telegramUsername,
        chatId: tgPendingChatId,
        otpToken: tgOtpToken,
        actorName: userName,
        actorRole: userRole,
      })
      setTelegramVerified(true)
      setTelegramChatId(updated.telegram_chat_id)
      setTelegramUsername(updated.telegram_username)
      setTgLinkCodeSent(false)
      setTgLinkCode('')
      setFeedback({
        type: 'success',
        text: `تم توثيق حساب تليجرام (@${updated.telegram_username}) بنجاح!`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setTgLinking(false)
    }
  }

  async function handleRequest2faOtp() {
    setFeedback(null)
    if (channel === 'telegram' && !telegramVerified) {
      setFeedback({
        type: 'error',
        text: 'يرجى ربط وتوثيق حساب تليجرام أولاً قبل تفعيل 2FA عبر تليجرام.',
      })
      return
    }
    setSaving2fa(true)
    try {
      const res = await requestOtpCode({
        userId,
        email: userEmail,
        purpose: 'enable_2fa',
        channel,
        telegramChatId,
        telegramUsername,
      })
      setTwoFactorOtpToken(res.otpToken || '')
      setTwoFactorOtpSent(true)
      setFeedback({
        type: 'success',
        text: res.simulated
          ? `وضع المحاكاة: رمز التحقق التجريبي هو (${res.code}). أدخله أدناه لتفعيل 2FA.`
          : `تم إرسال رمز التحقق إلى (${channel === 'telegram' ? `Telegram @${telegramUsername}` : userEmail}).`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSaving2fa(false)
    }
  }

  async function handleConfirmEnable2fa(e) {
    e.preventDefault()
    setFeedback(null)
    setSaving2fa(true)
    try {
      await verifyOtpCode({
        userId,
        email: userEmail,
        code: twoFactorOtpCode,
        purpose: 'enable_2fa',
        otpToken: twoFactorOtpToken,
      })
      await updateUserSecuritySettings(userId, {
        two_factor_enabled: true,
        two_factor_channel: channel,
        telegram_chat_id: telegramChatId,
        telegram_username: telegramUsername,
        telegram_verified: telegramVerified,
      })
      await createAuditLog({
        actor_type: userRole,
        actor_id: userId,
        event: 'TWO_FACTOR_ENABLED',
        before_json: { two_factor_enabled: false },
        after_json: {
          two_factor_enabled: true,
          channel,
          actor_name: userName,
        },
      })
      setTwoFactorEnabled(true)
      setTwoFactorOtpSent(false)
      setTwoFactorOtpCode('')
      setFeedback({
        type: 'success',
        text: 'تم تفعيل المصادقة الثنائية (2FA) بنجاح!',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSaving2fa(false)
    }
  }

  async function handleDisable2fa() {
    setFeedback(null)
    setSaving2fa(true)
    try {
      await updateUserSecuritySettings(userId, {
        two_factor_enabled: false,
        two_factor_channel: channel,
      })
      await createAuditLog({
        actor_type: userRole,
        actor_id: userId,
        event: 'TWO_FACTOR_DISABLED',
        before_json: { two_factor_enabled: true },
        after_json: { two_factor_enabled: false, actor_name: userName },
      })
      setTwoFactorEnabled(false)
      setTwoFactorOtpSent(false)
      setFeedback({
        type: 'success',
        text: 'تم إيقاف المصادقة الثنائية (2FA).',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSaving2fa(false)
    }
  }

  async function handleRequestPwOtp() {
    setFeedback(null)
    if (newPassword.length < 6) {
      setFeedback({
        type: 'error',
        text: 'كلمة المرور الجديدة يجب أن تتكون من 6 أحرف على الأقل.',
      })
      return
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        text: 'كلمتا المرور غير متطابقتين.',
      })
      return
    }
    if (pwChannel === 'telegram' && !telegramVerified) {
      setFeedback({
        type: 'error',
        text: 'يرجى ربط وتوثيق حساب تليجرام أولاً لاستلام الرمز عبر تليجرام.',
      })
      return
    }
    setSavingPw(true)
    try {
      const res = await requestOtpCode({
        userId,
        email: userEmail,
        purpose: 'password_change',
        channel: pwChannel,
        telegramChatId,
        telegramUsername,
      })
      setPwOtpToken(res.otpToken || '')
      setPwOtpSent(true)
      setFeedback({
        type: 'success',
        text: res.simulated
          ? `وضع المحاكاة: رمز تغيير كلمة المرور هو (${res.code}).`
          : `تم إرسال رمز التحقق لتغيير كلمة المرور عبر ${pwChannel === 'telegram' ? 'بوت تليجرام' : 'البريد الإلكتروني (Gmail)'}.`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSavingPw(false)
    }
  }

  async function handleConfirmPasswordChange(e) {
    e.preventDefault()
    setFeedback(null)
    setSavingPw(true)
    try {
      await verifyOtpCode({
        userId,
        email: userEmail,
        code: pwOtpCode,
        purpose: 'password_change',
        otpToken: pwOtpToken,
      })
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
        })
        if (error) throw error
      }
      await createAuditLog({
        actor_type: userRole,
        actor_id: userId,
        event: 'PASSWORD_CHANGED',
        before_json: null,
        after_json: {
          actor_name: userName,
          channel: pwChannel,
          verified_via_otp: true,
        },
      })
      setNewPassword('')
      setConfirmPassword('')
      setPwOtpCode('')
      setPwOtpSent(false)
      setFeedback({
        type: 'success',
        text: 'تم تحديث كلمة المرور بنجاح وتسجيل العملية في سجل التدقيق.',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSavingPw(false)
    }
  }

  async function handleRequestEmailChangeOtp() {
    setFeedback(null)
    const cleanNew = newEmailInput.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNew)) {
      setFeedback({ type: 'error', text: 'يرجى إدخال بريد إلكتروني صحيح.' })
      return
    }
    if (cleanNew === userEmail.toLowerCase()) {
      setFeedback({
        type: 'error',
        text: 'البريد الإلكتروني الجديد مطابق للبريد الحالي.',
      })
      return
    }
    setSavingEmail(true)
    try {
      const res = await requestOtpCode({
        userId,
        email: cleanNew,
        purpose: 'email_change',
        channel: 'email',
      })
      setEmailOtpToken(res.otpToken || '')
      setEmailOtpSent(true)
      setFeedback({
        type: 'success',
        text: res.simulated
          ? `وضع المحاكاة: رمز تأكيد البريد الجديد هو (${res.code}).`
          : `تم إرسال رمز التحقق (6 أرقام) إلى البريد الجديد (${cleanNew}).`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSavingEmail(false)
    }
  }

  async function handleConfirmEmailChange(e) {
    e.preventDefault()
    setFeedback(null)
    const cleanNew = newEmailInput.trim().toLowerCase()
    setSavingEmail(true)
    try {
      const res = await fetch('/api/change-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          oldEmail: userEmail,
          newEmail: cleanNew,
          otpCode: emailOtpCode.trim(),
          otpToken: emailOtpToken,
          actorRole: userRole,
          actorName: userName,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (json?.simulated) {
          await verifyOtpCode({
            userId,
            email: cleanNew,
            code: emailOtpCode,
            purpose: 'email_change',
          })
          await createAuditLog({
            actor_type: userRole,
            actor_id: userId,
            event: 'EMAIL_CHANGED',
            before_json: { email: userEmail },
            after_json: { email: cleanNew, actor_name: userName },
          })
        } else {
          throw new Error(json?.error || 'تعذر تحديث البريد الإلكتروني.')
        }
      }

      await onEmailUpdated?.(cleanNew)
      setShowChangeEmail(false)
      setNewEmailInput('')
      setEmailOtpCode('')
      setEmailOtpSent(false)
      setFeedback({
        type: 'success',
        text: `تم تحديث البريد الإلكتروني إلى (${cleanNew}) بنجاح!`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message })
    } finally {
      setSavingEmail(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              الأمان والملف الشخصي (Profile &amp; Security)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {userName} • <span className="font-mono">{userRole}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 bg-slate-100 p-1.5 mx-6 mt-4 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setActiveTab('security')
              setFeedback(null)
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition ${
              activeTab === 'security'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>المصادقة وتليجرام</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('password')
              setFeedback(null)
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition ${
              activeTab === 'password'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>كلمة المرور</span>
          </button>
          {canShowQr && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('qr')
                setFeedback(null)
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition ${
                activeTab === 'qr'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>بطاقة QR</span>
            </button>
          )}
        </div>

        <div className="p-6 space-y-4 overflow-y-auto text-xs">
          {feedback && (
            <div
              className={`flex items-start gap-2 p-3 rounded-xl border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* TAB 1: Change Email + Telegram Linking + 2FA Settings */}
          {activeTab === 'security' && (
            <div className="space-y-5">
              {/* Change Email Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-indigo-600" />
                      <span>البريد الإلكتروني للحساب (Change Email)</span>
                    </h4>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5" dir="ltr">
                      {userEmail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangeEmail((v) => !v)
                      setEmailOtpSent(false)
                      setEmailOtpCode('')
                      setFeedback(null)
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-[11px] transition"
                  >
                    {showChangeEmail ? 'إلغاء' : 'تغيير البريد الإلكتروني'}
                  </button>
                </div>

                {showChangeEmail && (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        البريد الإلكتروني الجديد
                      </label>
                      <input
                        type="email"
                        dir="ltr"
                        disabled={emailOtpSent}
                        value={newEmailInput}
                        onChange={(e) => setNewEmailInput(e.target.value)}
                        placeholder="new-email@gmail.com"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-left disabled:bg-slate-100"
                      />
                    </div>

                    {!emailOtpSent ? (
                      <button
                        type="button"
                        disabled={savingEmail || !newEmailInput.trim()}
                        onClick={handleRequestEmailChangeOtp}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold transition"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {savingEmail
                            ? 'جاري الإرسال...'
                            : 'إرسال رمز التحقق للبريد الجديد'}
                        </span>
                      </button>
                    ) : (
                      <form onSubmit={handleConfirmEmailChange} className="space-y-2.5">
                        <input
                          type="text"
                          required
                          dir="ltr"
                          maxLength={6}
                          value={emailOtpCode}
                          onChange={(e) => setEmailOtpCode(e.target.value)}
                          placeholder="رمز التحقق (6 أرقام)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-center tracking-widest"
                        />
                        <button
                          type="submit"
                          disabled={savingEmail}
                          className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold transition"
                        >
                          {savingEmail ? 'جاري التحديث...' : 'تأكيد وتحديث البريد'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Link & Verify Telegram Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900">
                      ربط وتوثيق حساب تليجرام (Telegram Handshake)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      اربط حسابك لاستلام أكواد OTP مباشرة عبر بوت تليجرام
                    </p>
                  </div>
                  {telegramVerified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>موثّق عبر تليجرام (@{telegramUsername})</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={telegramUsername}
                    onChange={(e) => setTelegramUsername(e.target.value)}
                    placeholder="@username"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-left"
                  />
                  <a
                    href={`https://t.me/${botUsername}?start=link`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold transition whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح البوت (Start)</span>
                  </a>
                  <button
                    type="button"
                    disabled={tgLinking || !telegramUsername.trim()}
                    onClick={handleSendTelegramLinkCode}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold transition whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{tgLinking ? 'جاري الفحص...' : 'إرسال كود التوثيق'}</span>
                  </button>
                </div>

                {tgNeedsStart && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center justify-between gap-2">
                    <span>اضغط Start في البوت أولاً ثم أعد المحاولة:</span>
                    <a
                      href={`https://t.me/${botUsername}?start=link`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono font-bold underline text-sky-700"
                      dir="ltr"
                    >
                      t.me/{botUsername}
                    </a>
                  </div>
                )}

                {tgLinkCodeSent && (
                  <form
                    onSubmit={handleVerifyTelegramLink}
                    className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200"
                  >
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={6}
                      value={tgLinkCode}
                      onChange={(e) => setTgLinkCode(e.target.value)}
                      placeholder="كود التوثيق (6 أرقام)"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-center tracking-widest"
                    />
                    <button
                      type="submit"
                      disabled={tgLinking}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold transition"
                    >
                      {tgLinking ? 'جاري التوثيق...' : 'تأكيد التوثيق'}
                    </button>
                  </form>
                )}
              </div>

              {/* 2FA Status & Channel */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="font-bold text-slate-900 block">
                    حالة المصادقة الثنائية (2FA)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {loadingSettings
                      ? 'جاري التحميل...'
                      : twoFactorEnabled
                        ? 'مفعلة — يتطلب رمز OTP عند تسجيل الدخول'
                        : 'غير مفعلة'}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full font-bold text-[11px] border ${
                    twoFactorEnabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-200 text-slate-700 border-slate-300'
                  }`}
                >
                  {twoFactorEnabled ? 'مفعل' : 'معطل'}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  قناة استلام رمز التحقق (OTP Channel)
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="email">البريد الإلكتروني (Gmail: {userEmail})</option>
                  <option value="telegram" disabled={!telegramVerified}>
                    بوت تليجرام (Telegram Bot){' '}
                    {telegramVerified
                      ? `— @${telegramUsername}`
                      : '— يتطلب التوثيق أعلاه'}
                  </option>
                </select>
              </div>

              {twoFactorEnabled ? (
                <button
                  type="button"
                  disabled={saving2fa}
                  onClick={handleDisable2fa}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold transition"
                >
                  {saving2fa ? 'جاري التحديث...' : 'إيقاف المصادقة الثنائية (2FA)'}
                </button>
              ) : !twoFactorOtpSent ? (
                <button
                  type="button"
                  disabled={saving2fa}
                  onClick={handleRequest2faOtp}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold transition"
                >
                  <Send className="w-4 h-4" />
                  <span>{saving2fa ? 'جاري الإرسال...' : 'إرسال رمز اختبار وتفعيل 2FA'}</span>
                </button>
              ) : (
                <form
                  onSubmit={handleConfirmEnable2fa}
                  className="space-y-3 pt-2 border-t border-slate-100"
                >
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      أدخل رمز التحقق المكون من 6 أرقام
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={6}
                      value={twoFactorOtpCode}
                      onChange={(e) => setTwoFactorOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono text-center text-base tracking-widest"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving2fa}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold transition"
                  >
                    {saving2fa ? 'جاري التحقق...' : 'تأكيد وتفعيل 2FA'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: Change Password */}
          {activeTab === 'password' && (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  إرسال رمز التحقق عبر
                </label>
                <select
                  value={pwChannel}
                  onChange={(e) => setPwChannel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="email">البريد الإلكتروني (Gmail: {userEmail})</option>
                  <option value="telegram" disabled={!telegramVerified}>
                    بوت تليجرام (Telegram Bot){' '}
                    {telegramVerified
                      ? `— @${telegramUsername}`
                      : '— يتطلب التوثيق أولاً'}
                  </option>
                </select>
              </div>

              {!pwOtpSent ? (
                <button
                  type="button"
                  disabled={savingPw}
                  onClick={handleRequestPwOtp}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold transition"
                >
                  <Send className="w-4 h-4" />
                  <span>{savingPw ? 'جاري الإرسال...' : 'إرسال رمز التحقق OTP'}</span>
                </button>
              ) : (
                <form
                  onSubmit={handleConfirmPasswordChange}
                  className="space-y-3 pt-2 border-t border-slate-100"
                >
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      رمز التحقق (6 أرقام)
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={6}
                      value={pwOtpCode}
                      onChange={(e) => setPwOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono text-center text-base tracking-widest"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPw}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold transition"
                  >
                    {savingPw ? 'جاري التحديث...' : 'تأكيد وتغيير كلمة المرور'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: Digital QR Identity Card (Excluded for Supervisors) */}
          {activeTab === 'qr' && canShowQr && (
            <div className="flex flex-col items-center text-center space-y-4 py-2">
              <div
                ref={qrWrapperRef}
                className="p-4 rounded-2xl bg-white border-2 border-emerald-500/30 shadow-sm"
              >
                <QRCodeSVG
                  value={qrPayload}
                  size={180}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                  level="M"
                />
              </div>

              <div>
                <h4 className="font-extrabold text-slate-900 text-sm">
                  {userName}
                </h4>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[11px] font-bold">
                  {userRole} • WaselnaResolve
                </span>
                <p className="font-mono text-[11px] text-slate-400 mt-1.5">
                  UID: {userId}
                </p>
              </div>

              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={handleCopyUid}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition"
                >
                  {copiedId ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedId ? 'تم النسخ!' : 'نسخ المعرف ID'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold transition"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل QR</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
