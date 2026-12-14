import { useState, useMemo } from 'react'
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Sparkles,
  Play,
  CheckCircle2,
  XCircle,
  Filter,
  Activity,
  Clock,
  FileCheck2,
  Eye,
  X,
} from 'lucide-react'
import { runSecuritySelfTests } from '../security/securityTests'
import { isSupabaseConfigured } from '../lib/supabase'
import { formatDateTimeAr } from '../utils/formatters'

function getThreatLevel(log) {
  const severity = log?.after_json?.severity
  if (severity === 'HIGH') return 'HIGH'
  if (severity === 'MEDIUM') return 'MEDIUM'
  if (log?.event?.startsWith('SECURITY_ALERT_')) return 'HIGH'
  if (log?.event === 'SECURITY_INPUT_SANITIZED') return 'LOW'
  return 'INFO'
}

export function SocSecurityPanel({ auditLogs = [], requireAuthForAction }) {
  const [logFilter, setLogFilter] = useState('ALL') // 'ALL' | 'ALERTS' | 'SANITIZED'
  const [testResults, setTestResults] = useState(null)
  const [lastRunAt, setLastRunAt] = useState(null)
  const [selectedAuditLog, setSelectedAuditLog] = useState(null)

  const socMetrics = useMemo(() => {
    const promptInjections = auditLogs.filter(
      (l) => l.event === 'SECURITY_ALERT_PROMPT_INJECTION'
    ).length
    const unauthorizedAttempts = auditLogs.filter(
      (l) => l.event === 'SECURITY_ALERT_UNAUTHORIZED_ACCESS'
    ).length
    const sanitizedInputs = auditLogs.filter(
      (l) => l.event === 'SECURITY_INPUT_SANITIZED'
    ).length
    const rateLimited = auditLogs.filter(
      (l) => l.event === 'SECURITY_ALERT_RATE_LIMIT'
    ).length

    return {
      promptInjections,
      unauthorizedAttempts,
      sanitizedInputs,
      rateLimited,
    }
  }, [auditLogs])

  const filteredLogs = useMemo(() => {
    if (logFilter === 'ALERTS') {
      return auditLogs.filter((l) => l.event?.startsWith('SECURITY_ALERT_'))
    }
    if (logFilter === 'SANITIZED') {
      return auditLogs.filter((l) => l.event === 'SECURITY_INPUT_SANITIZED')
    }
    return auditLogs
  }, [auditLogs, logFilter])

  function handleRunTests() {
    if (requireAuthForAction && !requireAuthForAction()) return
    const results = runSecuritySelfTests(auditLogs)
    setTestResults(results)
    setLastRunAt(new Date().toISOString())
  }

  const testSummary = useMemo(() => {
    if (!testResults) return null
    const total = testResults.length
    const passed = testResults.filter((t) => t.passed).length
    const scorePct = total > 0 ? Math.round((passed / total) * 100) : 0
    const totalDuration = testResults
      .reduce((acc, t) => acc + t.durationMs, 0)
      .toFixed(2)

    const categories = [
      {
        label: 'OWASP LLM01 (Prompt Injection)',
        items: testResults.filter((t) => t.category.includes('LLM01')),
      },
      {
        label: 'OWASP A03 (XSS & SQLi)',
        items: testResults.filter((t) => t.category.includes('A03')),
      },
      {
        label: 'OWASP A01 (RBAC & IDOR)',
        items: testResults.filter((t) => t.category.includes('A01')),
      },
      {
        label: 'Privacy, Rate Limit & AI Guard',
        items: testResults.filter(
          (t) =>
            !t.category.includes('LLM01') &&
            !t.category.includes('A03') &&
            !t.category.includes('A01')
        ),
      },
    ].map((cat) => {
      const catPassed = cat.items.filter((i) => i.passed).length
      const catTotal = cat.items.length || 1
      return {
        ...cat,
        passed: catPassed,
        total: cat.items.length,
        pct: Math.round((catPassed / catTotal) * 100),
      }
    })

    return { total, passed, scorePct, totalDuration, categories }
  }, [testResults])

  return (
    <div className="space-y-6">
      {/* Live SOC Threat & Governance Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SocMetricCard
          title="محاولات حقن الأوامر المحظورة"
          subtitle="Blocked Prompt Injections"
          value={socMetrics.promptInjections}
          icon={ShieldAlert}
          tone="rose"
        />
        <SocMetricCard
          title="محاولات الوصول غير المصرح"
          subtitle="Unauthorized / IDOR Attempts"
          value={socMetrics.unauthorizedAttempts}
          icon={Lock}
          tone="amber"
        />
        <SocMetricCard
          title="مدخلات تم تطهيرها"
          subtitle="Sanitized Inputs & Rate Limits"
          value={socMetrics.sanitizedInputs + socMetrics.rateLimited}
          icon={Sparkles}
          tone="indigo"
        />
        <SocMetricCard
          title="حالة الامتثال و RLS"
          subtitle={
            isSupabaseConfigured
              ? 'Supabase RLS + SecurityGuard Active'
              : 'Local Demo + SecurityGuard Active'
          }
          value="100% محمي"
          icon={ShieldCheck}
          tone="emerald"
        />
      </section>

      {/* Interactive Automated Security Self-Test Runner */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-gradient-to-l from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold">
                فحص الأمان الآلي (OWASP Top 10 & LLM01 Self-Test)
              </h3>
              <p className="text-xs text-slate-300">
                تشغيل 10 اختبارات أمنية حية ضد جدار الحماية وصلاحيات الوصول
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunTests}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition shadow-sm shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>تشغيل فحص الأمان والـ OWASP</span>
          </button>
        </div>

        {testSummary ? (
          <div className="p-4 sm:p-6 space-y-6">
            {/* Security Score Chart & Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center bg-slate-50 rounded-2xl border border-slate-200/80 p-4 sm:p-5">
              <div className="lg:col-span-4 flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="10"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke={testSummary.scorePct === 100 ? '#10b981' : '#f59e0b'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={251.2}
                      strokeDashoffset={
                        251.2 - (251.2 * testSummary.scorePct) / 100
                      }
                    />
                  </svg>
                  <span className="absolute text-lg font-extrabold text-slate-900">
                    {testSummary.scorePct}%
                  </span>
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-500 block">
                    نتيجة الفحص الأمني
                  </span>
                  <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                    {testSummary.passed} / {testSummary.total} ناجح
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>الزمن الكلي: {testSummary.totalDuration} ms</span>
                  </div>
                  {lastRunAt && (
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      آخر فحص: {formatDateTimeAr(lastRunAt)}
                    </div>
                  )}
                </div>
              </div>

              {/* Category Bar Chart */}
              <div className="lg:col-span-8 space-y-3">
                <div className="text-xs font-bold text-slate-700">
                  توزيع النجاح حسب فئات OWASP & الحوكمة:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {testSummary.categories.map((cat) => (
                    <div
                      key={cat.label}
                      className="bg-white p-3 rounded-xl border border-slate-200/80 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-slate-800">{cat.label}</span>
                        <span className="text-emerald-700 font-mono">
                          {cat.passed}/{cat.total} ({cat.pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            cat.pct === 100 ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${cat.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 10 Test Cases Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-right text-xs min-w-[720px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 font-bold">الكود</th>
                    <th className="py-3 px-3 font-bold">الفئة والاختبار</th>
                    <th className="py-3 px-3 font-bold">الحمولة (Payload)</th>
                    <th className="py-3 px-3 font-bold">النتيجة الفعلية</th>
                    <th className="py-3 px-3 font-bold">الزمن</th>
                    <th className="py-3 px-3 font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {testResults.map((tc) => (
                    <tr key={tc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {tc.id}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{tc.title}</div>
                        <div className="text-[11px] text-indigo-600 font-semibold">
                          {tc.category}
                        </div>
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-[11px] text-slate-600 max-w-[200px] truncate"
                        dir="ltr"
                        title={tc.payload}
                      >
                        {tc.payload}
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-[11px] text-slate-700 max-w-[220px] truncate"
                        dir="ltr"
                        title={tc.actual}
                      >
                        {tc.actual}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {tc.durationMs} ms
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {tc.passed ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>PASS</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>FAIL</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-slate-500">
            اضغط على زر <strong>&quot;تشغيل فحص الأمان والـ OWASP&quot;</strong> لتنفيذ 10 اختبارات أمنية حية وعرض مخطط الامتثال.
          </div>
        )}
      </section>

      {/* SOC Incident & Audit Stream */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                بث حوادث الأمن وسجل التدقيق (SOC Incident Stream)
              </h3>
              <p className="text-xs text-slate-500">
                مراقبة فورية لتنبيهات الاختراق وحقن الأوامر مع كامل تفاصيل before/after
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl self-start sm:self-auto">
            <Filter className="w-3.5 h-3.5 text-slate-500 mx-1.5" />
            {[
              { id: 'ALL', label: `الكل (${auditLogs.length})` },
              {
                id: 'ALERTS',
                label: `تنبيهات أمنية (${socMetrics.promptInjections + socMetrics.unauthorizedAttempts + socMetrics.rateLimited})`,
              },
              { id: 'SANITIZED', label: `تطهير (${socMetrics.sanitizedInputs})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLogFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  logFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs min-w-[760px]">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-bold">الجهة (Actor)</th>
                <th className="py-3 px-4 font-bold">الحدث (Event)</th>
                <th className="py-3 px-4 font-bold">مستوى الخطورة</th>
                <th className="py-3 px-4 font-bold">قبل (Before)</th>
                <th className="py-3 px-4 font-bold">بعد (After)</th>
                <th className="py-3 px-4 font-bold">التوقيت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    لا توجد سجلات مطابقة للفلتر الحالي.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const threatLevel = getThreatLevel(log)
                  const isAlert = log.event?.startsWith('SECURITY_ALERT_')
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedAuditLog(log)}
                      title="اضغط لعرض التفاصيل الكاملة"
                      className={`cursor-pointer transition ${
                        isAlert
                          ? 'bg-rose-50/40 hover:bg-rose-50/80'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {log.after_json?.actor_name
                          ? `${log.actor_type} - ${log.after_json.actor_name}`
                          : log.actor_type}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                            isAlert
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : log.event === 'SECURITY_INPUT_SANITIZED'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-100'
                          }`}
                        >
                          {log.event}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                            threatLevel === 'HIGH'
                              ? 'bg-rose-600 text-white border-rose-700'
                              : threatLevel === 'MEDIUM'
                                ? 'bg-amber-500 text-white border-amber-600'
                                : threatLevel === 'LOW'
                                  ? 'bg-sky-100 text-sky-800 border-sky-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {threatLevel}
                        </span>
                      </td>
                      <td
                        className="py-3 px-4 font-mono text-[11px] text-slate-500 max-w-xs truncate"
                        dir="ltr"
                      >
                        {log.before_json ? JSON.stringify(log.before_json) : '—'}
                      </td>
                      <td
                        className="py-3 px-4 font-mono text-[11px] text-slate-700 max-w-xs truncate"
                        dir="ltr"
                      >
                        {log.after_json ? JSON.stringify(log.after_json) : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{formatDateTimeAr(log.created_at)}</span>
                          <Eye className="w-3.5 h-3.5 text-indigo-500" />
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SOC Audit Event Details Modal */}
      {selectedAuditLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-bold text-slate-900">
                  تفاصيل الحدث الأمني (SOC Event Inspector)
                </h3>
                <span
                  className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                    getThreatLevel(selectedAuditLog) === 'HIGH'
                      ? 'bg-rose-600 text-white border-rose-700'
                      : getThreatLevel(selectedAuditLog) === 'MEDIUM'
                        ? 'bg-amber-500 text-white border-amber-600'
                        : getThreatLevel(selectedAuditLog) === 'LOW'
                          ? 'bg-sky-100 text-sky-800 border-sky-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {getThreatLevel(selectedAuditLog)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-slate-500 block mb-0.5">
                    الجهة المنفذة (Actor):
                  </span>
                  <span className="font-bold text-slate-900">
                    {selectedAuditLog.after_json?.actor_name
                      ? `${selectedAuditLog.actor_type} - ${selectedAuditLog.after_json.actor_name}`
                      : `${selectedAuditLog.actor_type} (${selectedAuditLog.actor_id})`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">
                    التوقيت (Timestamp):
                  </span>
                  <span className="font-bold text-slate-900">
                    {formatDateTimeAr(selectedAuditLog.created_at)}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 block mb-0.5">
                    نوع الحدث (Event Type):
                  </span>
                  <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                    {selectedAuditLog.event}
                  </span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1.5">
                  الحالة قبل التغيير (Before Payload):
                </span>
                <pre
                  dir="ltr"
                  className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-words"
                >
                  {selectedAuditLog.before_json
                    ? JSON.stringify(selectedAuditLog.before_json, null, 2)
                    : 'null (لا توجد بيانات سابقة)'}
                </pre>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1.5">
                  الحالة بعد التغيير (After Payload):
                </span>
                <pre
                  dir="ltr"
                  className="p-3.5 rounded-xl bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-words"
                >
                  {selectedAuditLog.after_json
                    ? JSON.stringify(selectedAuditLog.after_json, null, 2)
                    : 'null'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SocMetricCard({ title, subtitle, value, icon: Icon, tone }) {
  const tones = {
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
    amber: 'bg-amber-50 text-amber-600 border-amber-100',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="text-xs font-bold text-slate-700 block truncate">
          {title}
        </span>
        <span className="text-[11px] text-slate-400 block truncate">
          {subtitle}
        </span>
        <span className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1.5 block">
          {value}
        </span>
      </div>
      <div
        className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
          tones[tone] || tones.indigo
        }`}
      >
        <Icon className="w-5 h-5" />
      </div>
    </div>
  )
}
