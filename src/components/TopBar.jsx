import {
  ShieldCheck,
  Headphones,
  User,
  RefreshCw,
  LogIn,
  LogOut,
  Database,
  Sparkles,
} from 'lucide-react'
import { isSupabaseConfigured } from '../lib/supabase'

const ROLES = [
  {
    id: 'Customer',
    label: 'بوابة العميل',
    sublabel: 'Customer',
    icon: User,
  },
  {
    id: 'Support Agent',
    label: 'أخصائي الدعم',
    sublabel: 'Support Agent',
    icon: Headphones,
  },
  {
    id: 'Supervisor',
    label: 'المشرف والحوكمة',
    sublabel: 'Supervisor',
    icon: ShieldCheck,
  },
]

export function TopBar({
  activeRole,
  onSelectRole,
  authUser,
  onOpenAuth,
  onSignOut,
  onRefresh,
  refreshing,
}) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                وصلنا ريزولف
              </h1>
              <span className="hidden sm:inline-block text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
                Waselna Resolve
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500">
              مركز حلول خدمة العملاء الذكي للتجارة الإلكترونية
            </p>
          </div>
        </div>

        {/* Demo Role Switcher */}
        <div className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 overflow-x-auto">
          <span className="hidden xl:inline-block text-[11px] font-semibold text-slate-500 px-2 shrink-0">
            وضع العرض السريع:
          </span>
          {ROLES.map((r) => {
            const Icon = r.icon
            const isActive = activeRole === r.id
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelectRole(r.id)}
                className={`flex-1 lg:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{r.label}</span>
              </button>
            )
          })}
        </div>

        {/* Status & Auth Controls */}
        <div className="order-2 lg:order-3 flex items-center gap-1.5 sm:gap-2">
          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
              isSupabaseConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
            title={
              isSupabaseConfigured
                ? 'متصل بقاعدة بيانات Supabase'
                : 'يعمل ببيانات تجريبية محلية لعدم وجود مفاتيح Supabase في .env'
            }
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isSupabaseConfigured ? 'Supabase متصل' : 'وضع التجربة المحلي'}</span>
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-700 hover:bg-slate-50 transition disabled:opacity-50"
            title="تحديث البيانات"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          {authUser ? (
            <div className="flex items-center gap-2 ps-2 border-s border-slate-200">
              <div className="text-start hidden sm:block">
                <div className="text-xs font-bold text-slate-800">
                  {authUser.user_metadata?.name || authUser.email}
                </div>
                <div className="text-[11px] text-slate-500">
                  {authUser.user_metadata?.role || activeRole}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shadow-sm"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>دخول / حساب</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
