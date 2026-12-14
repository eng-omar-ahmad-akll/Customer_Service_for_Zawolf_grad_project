import { useState } from 'react'
import { X, LogIn, UserPlus, AlertCircle, CheckCircle2, ShieldCheck, KeyRound } from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { WaselnaLogo } from './WaselnaLogo'
import {
  getUserSecuritySettings,
  requestOtpCode,
  verifyOtpCode,
  createAuditLog,
} from '../services/resolveApi'

function mapAuthErrorToArabic(err) {
  const msg = (err?.message || '').toLowerCase()
  if (msg.includes('invalid login credentials')) {
    return 'بيانات الدخول غير صحيحة. تأكد من البريد الإلكتروني وكلمة المرور.'
  }
  if (msg.includes('email not confirmed')) {
    return 'يرجى تأكيد بريدك الإلكتروني أولاً عبر الرابط المرسل إليك.'
  }
  if (msg.includes('password') && (msg.includes('6') || msg.includes('weak'))) {
    return 'كلمة المرور ضعيفة: يجب أن تتكون من 6 أحرف على الأقل.'
  }
  if (msg.includes('user already registered') || msg.includes('already been registered')) {
    return 'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول.'
  }
  if (msg.includes('signup is disabled')) {
    return 'إنشاء الحسابات الجديدة معطل حالياً في إعدادات Supabase.'
  }
  return err?.message || 'حدث خطأ أثناء المصادقة. يرجى المحاولة مرة أخرى.'
}

async function resolveUserRoleAndName(user) {
  const metaRole = user?.user_metadata?.role
  const metaName = user?.user_metadata?.name
  if (metaRole) {
    return { role: metaRole, name: metaName || user.email }
  }
  try {
    const { data: profile } = await supabase
      .from('users')
      .select('role, name')
      .eq('id', user.id)
      .single()
    if (profile?.role) {
      return {
        role: profile.role,
        name: profile.name || metaName || user.email,
      }
    }
  } catch {
    // Fallback gracefully if public.users row does not exist yet
  }
  return { role: 'Customer', name: metaName || user?.email || 'مستخدم' }
}

export function AuthModal({ isOpen, initialNotice = '', onClose, onAuthSuccess }) {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'forgot' | '2fa'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [signupTelegramUsername, setSignupTelegramUsername] = useState('')
  const [role, setRole] = useState('Customer')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // 2FA & Forgot Password OTP state
  const [otpCode, setOtpCode] = useState('')
  const [authOtpToken, setAuthOtpToken] = useState('')
  const [pending2faUser, setPending2faUser] = useState(null)
  const [pending2faRole, setPending2faRole] = useState('Customer')
  const [pending2faSettings, setPending2faSettings] = useState(null)
  const [forgotOtpSent, setForgotOtpSent] = useState(false)
  const [forgotOtpToken, setForgotOtpToken] = useState('')
  const [forgotChannel, setForgotChannel] = useState('email')
  const [forgotIdentifier, setForgotIdentifier] = useState('')
  const [newResetPassword, setNewResetPassword] = useState('')

  if (!isOpen) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')

    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg(
        'لم يتم إعداد مفاتيح Supabase في ملف .env بعد. يمكنك استخدام مبدّل الأدوار التجريبي في الشريط العلوي.'
      )
      return
    }

    setLoading(true)
    try {
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error

        const resolved = await resolveUserRoleAndName(data.user)
        const enrichedUser = {
          ...data.user,
          user_metadata: {
            ...data.user.user_metadata,
            role: resolved.role,
            name: resolved.name,
          },
        }

        // Check if 2FA is enabled for this user
        const secCfg = await getUserSecuritySettings(data.user.id)
        if (secCfg.two_factor_enabled) {
          const active2faChannel =
            secCfg.two_factor_channel === 'telegram' && secCfg.telegram_verified
              ? 'telegram'
              : 'email'
          const otpRes = await requestOtpCode({
            userId: data.user.id,
            email: data.user.email,
            purpose: 'two_factor',
            channel: active2faChannel,
            telegramChatId: secCfg.telegram_chat_id || '',
            telegramUsername: secCfg.telegram_username || '',
          })
          setPending2faUser(enrichedUser)
          setPending2faRole(resolved.role)
          setPending2faSettings(secCfg)
          setAuthOtpToken(otpRes.otpToken || '')
          setOtpCode('')
          setMode('2fa')
          setSuccessMsg(
            otpRes.simulated
              ? `المصادقة الثنائية مفعلة (وضع المحاكاة): رمز التحقق هو (${otpRes.code}).`
              : `تم إرسال رمز التحقق الثنائي إلى (${active2faChannel === 'telegram' ? `Telegram @${secCfg.telegram_username}` : data.user.email}).`
          )
          return
        }

        onAuthSuccess?.(enrichedUser, resolved.role)
        onClose()
      } else if (mode === '2fa') {
        await verifyOtpCode({
          userId: pending2faUser?.id,
          email: pending2faUser?.email || email.trim(),
          code: otpCode,
          purpose: 'two_factor',
          otpToken: authOtpToken,
        })
        onAuthSuccess?.(pending2faUser, pending2faRole)
        setPending2faUser(null)
        setAuthOtpToken('')
        setOtpCode('')
        setMode('login')
        onClose()
      } else if (mode === 'forgot') {
        const rawIdent = forgotIdentifier.trim()
        const isTgUsername = rawIdent.startsWith('@') || !rawIdent.includes('@')
        const emailVal = !isTgUsername ? rawIdent.toLowerCase() : ''
        const tgVal = isTgUsername
          ? rawIdent.replace(/^@+/, '').toLowerCase()
          : ''

        if (!forgotOtpSent) {
          const otpRes = await requestOtpCode({
            email: emailVal,
            telegramUsername: tgVal,
            purpose: 'password_reset',
            channel: forgotChannel,
          })
          setForgotOtpToken(otpRes.otpToken || '')
          setForgotOtpSent(true)
          setSuccessMsg(
            otpRes.simulated
              ? `وضع المحاكاة: رمز استعادة كلمة المرور هو (${otpRes.code}).`
              : `تم إرسال رمز استعادة كلمة المرور عبر ${forgotChannel === 'telegram' ? 'بوت تليجرام (Telegram Bot)' : 'البريد الإلكتروني (Gmail)'}.`
          )
        } else {
          if (newResetPassword.length < 6) {
            throw new Error('كلمة المرور الجديدة يجب أن تتكون من 6 أحرف على الأقل.')
          }
          const res = await fetch('/api/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: emailVal || rawIdent,
              telegramUsername: tgVal,
              otpCode: otpCode.trim(),
              otpToken: forgotOtpToken,
              newPassword: newResetPassword,
            }),
          })
          const json = await res.json().catch(() => ({}))
          if (!res.ok) {
            if (json?.simulated) {
              await verifyOtpCode({
                email: emailVal,
                code: otpCode,
                purpose: 'password_reset',
              })
            } else {
              throw new Error(
                json?.error || 'تعذر إعادة تعيين كلمة المرور، تحقق من الرمز.'
              )
            }
          }
          await createAuditLog({
            actor_type: 'System',
            actor_id: rawIdent,
            event: 'PASSWORD_RESET_VIA_CUSTOM_OTP',
            before_json: null,
            after_json: {
              identifier: rawIdent,
              channel: forgotChannel,
              verified: true,
            },
          })
          setForgotOtpSent(false)
          setOtpCode('')
          setNewResetPassword('')
          setMode('login')
          setSuccessMsg(
            'تم تحديث كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.'
          )
        }
      } else {
        const cleanName = name.trim() || email.split('@')[0]
        const cleanEmail = email.trim().toLowerCase()
        const cleanTg = signupTelegramUsername
          .trim()
          .replace(/^@+/, '')
          .toLowerCase()

        if (!cleanTg) {
          throw new Error('يرجى إدخال اسم مستخدم تليجرام (@username).')
        }

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              name: cleanName,
              role,
              telegram_username: cleanTg,
            },
          },
        })
        if (error) throw error

        if (data.user) {
          try {
            await supabase.from('users').upsert(
              {
                id: data.user.id,
                email: cleanEmail,
                name: cleanName,
                role,
                telegram_username: cleanTg,
                active: true,
              },
              { onConflict: 'id' }
            )
          } catch {
            // Non-blocking sync to public.users
          }
        }

        if (data.session && data.user) {
          const enrichedUser = {
            ...data.user,
            user_metadata: {
              ...data.user.user_metadata,
              name: cleanName,
              role,
              telegram_username: cleanTg,
            },
          }
          onAuthSuccess?.(enrichedUser, role)
          onClose()
        } else {
          setSuccessMsg(
            'تم إنشاء الحساب بنجاح! يرجى تأكيد البريد الإلكتروني إذا كان التفعيل مفعلاً في Supabase، ثم تسجيل الدخول.'
          )
        }
      }
    } catch (err) {
      setErrorMsg(mapAuthErrorToArabic(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <WaselnaLogo className="w-8 h-8 rounded-lg shadow-sm shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {mode === 'login'
                ? 'تسجيل الدخول إلى وصلنا'
                : mode === 'signup'
                  ? 'إنشاء حساب جديد'
                  : mode === '2fa'
                    ? 'التحقق الثنائي (2FA)'
                    : 'استعادة كلمة المرور'}
            </h3>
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {initialNotice && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{initialNotice}</span>
            </div>
          )}

          {!isSupabaseConfigured && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                التطبيق يعمل حالياً في وضع التجربة المحلي. أضف{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_URL</code> و{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>{' '}
                لتفعيل تسجيل الدخول الحقيقي.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  الاسم الكامل
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: أحمد محمود"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  اسم مستخدم تليجرام (@username)
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={signupTelegramUsername}
                  onChange={(e) => setSignupTelegramUsername(e.target.value)}
                  placeholder="@username"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  الدور الوظيفي (Role Metadata)
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Customer">عميل (Customer)</option>
                  <option value="Support Agent">أخصائي دعم (Support Agent)</option>
                  <option value="Supervisor">مشرف (Supervisor)</option>
                  <option value="Security Admin">مسؤول أمن المعلومات (Security Admin / SOC)</option>
                </select>
              </div>
            </>
          )}

          {mode === '2fa' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  رمز التحقق الثنائي (6 أرقام)
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={async () => {
                    setErrorMsg('')
                    const res = await requestOtpCode({
                      userId: pending2faUser?.id,
                      email: pending2faUser?.email,
                      purpose: 'two_factor',
                      channel: 'email',
                    })
                    setAuthOtpToken(res.otpToken || '')
                    setSuccessMsg(
                      res.simulated
                        ? `وضع المحاكاة: رمز التحقق هو (${res.code}).`
                        : `تم إعادة إرسال الرمز إلى بريدك (${pending2faUser?.email}).`
                    )
                  }}
                  className="font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  إرسال الرمز عبر Gmail
                </button>
                {pending2faSettings?.telegram_verified && (
                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg('')
                      const res = await requestOtpCode({
                        userId: pending2faUser?.id,
                        email: pending2faUser?.email,
                        purpose: 'two_factor',
                        channel: 'telegram',
                        telegramChatId: pending2faSettings.telegram_chat_id,
                        telegramUsername: pending2faSettings.telegram_username,
                      })
                      setAuthOtpToken(res.otpToken || '')
                      setSuccessMsg(
                        res.simulated
                          ? `وضع المحاكاة: رمز التحقق هو (${res.code}).`
                          : `تم إرسال الرمز عبر بوت تليجرام (@${pending2faSettings.telegram_username}).`
                      )
                    }}
                    className="font-semibold text-sky-600 hover:text-sky-700"
                  >
                    إرسال الرمز عبر Telegram Bot
                  </button>
                )}
              </div>
            </div>
          ) : mode === 'forgot' ? (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  البريد الإلكتروني أو اسم مستخدم تليجرام (@username)
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  disabled={forgotOtpSent}
                  value={forgotIdentifier}
                  onChange={(e) => setForgotIdentifier(e.target.value)}
                  placeholder="name@company.com أو @username"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-left disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              {!forgotOtpSent && (
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    قناة إرسال رمز التحقق
                  </label>
                  <select
                    value={forgotChannel}
                    onChange={(e) => setForgotChannel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="email">البريد الإلكتروني (Gmail)</option>
                    <option value="telegram">بوت تليجرام (Telegram Bot)</option>
                  </select>
                </div>
              )}
              {forgotOtpSent && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      رمز التحقق (6 أرقام)
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-center text-base tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      كلمة المرور الجديدة
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  البريد الإلكتروني
                </label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-semibold text-slate-700">
                    كلمة المرور
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot')
                        setForgotOtpSent(false)
                        setOtpCode('')
                        setErrorMsg('')
                        setSuccessMsg('')
                      }}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm"
          >
            {mode === 'login' ? (
              <>
                <LogIn className="w-4 h-4" />
                <span>{loading ? 'جاري الدخول...' : 'تسجيل الدخول'}</span>
              </>
            ) : mode === '2fa' ? (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'جاري التحقق...' : 'تأكيد الدخول (2FA)'}</span>
              </>
            ) : mode === 'forgot' ? (
              <>
                <KeyRound className="w-4 h-4" />
                <span>
                  {loading
                    ? 'جاري التنفيذ...'
                    : forgotOtpSent
                      ? 'تأكيد واستعادة كلمة المرور'
                      : 'إرسال رمز التحقق OTP'}
                </span>
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" />
                <span>{loading ? 'جاري التسجيل...' : 'إنشاء الحساب'}</span>
              </>
            )}
          </button>

          <div className="text-center pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login')
                setForgotOtpSent(false)
                setPending2faUser(null)
                setErrorMsg('')
                setSuccessMsg('')
              }}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              {mode === 'login'
                ? 'ليس لديك حساب؟ أنشئ حساباً جديداً'
                : 'العودة لتسجيل الدخول'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
