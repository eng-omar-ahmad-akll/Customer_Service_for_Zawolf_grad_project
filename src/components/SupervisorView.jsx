import { useState, useMemo } from 'react'
import {
  Ticket,
  Clock,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Activity,
  Bot,
  FileJson,
  Shield,
  X,
  Eye,
  Flag,
} from 'lucide-react'
import {
  decideApprovalRequest,
  resolveReportedTicketBySupervisor,
} from '../services/resolveApi'
import {
  ApprovalStatusBadge,
  IntentBadge,
  PriorityBadge,
  StatusBadge,
} from './StatusBadge'
import {
  ACTION_TYPE_LABELS,
  formatCurrencyEGP,
  formatDateTimeAr,
  getSlaStatus,
} from '../utils/formatters'

export function SupervisorView({
  supervisorId,
  tickets,
  orders,
  approvalRequests,
  agentActions,
  auditLogs,
  onDataChanged,
  requireAuthForAction,
}) {
  const [processingId, setProcessingId] = useState(null)
  const [resolvingReportId, setResolvingReportId] = useState(null)
  const [activeLogTab, setActiveLogTab] = useState('audit') // 'audit' | 'actions'
  const [selectedAuditLog, setSelectedAuditLog] = useState(null)

  const reportedTickets = useMemo(
    () =>
      tickets.filter(
        (t) => t.is_reported === true || t.status === 'Escalated'
      ),
    [tickets]
  )

  const AUDIT_EVENT_LABELS = {
    TICKET_CREATED: 'إنشاء تذكرة جديدة',
    TICKET_UPDATED_BY_CUSTOMER: 'تعديل تذكرة بواسطة العميل',
    TICKET_DELETED_BY_CUSTOMER: 'حذف تذكرة بواسطة العميل',
    SUPPORT_REPLY_SENT: 'إرسال رد أخصائي الدعم',
    APPROVAL_REQUESTED: 'طلب موافقة على إجراء حساس',
    APPROVAL_GRANTED: 'اعتماد طلب الموافقة',
    APPROVAL_REJECTED: 'رفض طلب الموافقة',
    SECURITY_ALERT_PROMPT_INJECTION: 'تنبيه أمني: حظر حقن أوامر/إدخال ضار',
    SECURITY_ALERT_UNAUTHORIZED_ACCESS: 'تنبيه أمني: محاولة وصول غير مصرح بها',
    SECURITY_ALERT_RATE_LIMIT: 'تنبيه أمني: تجاوز حد الطلبات',
    SECURITY_INPUT_SANITIZED: 'تطهير مدخلات تلقائي',
  }

  const securityAlertCount = useMemo(
    () =>
      auditLogs.filter((l) => l.event?.startsWith('SECURITY_ALERT_')).length,
    [auditLogs]
  )

  const kpis = useMemo(() => {
    const total = tickets.length
    const awaitingApproval = tickets.filter(
      (t) => t.status === 'Awaiting Approval'
    ).length
    const escalated = tickets.filter((t) => t.status === 'Escalated').length
    const slaAtRisk = tickets.filter(
      (t) => getSlaStatus(t.sla_due_at, t.status).isAtRisk
    ).length

    return { total, awaitingApproval, escalated, slaAtRisk }
  }, [tickets])

  async function handleDecision(approval, decision) {
    if (requireAuthForAction && !requireAuthForAction()) return
    const ticket = tickets.find((t) => t.id === approval.ticket_id) || null
    setProcessingId(approval.id)
    try {
      await decideApprovalRequest({
        approval,
        ticket,
        decision,
        supervisorId,
      })
      await onDataChanged?.()
    } catch (err) {
      console.error('Failed to decide approval:', err)
    } finally {
      setProcessingId(null)
    }
  }

  async function handleResolveReported(ticket, decision) {
    if (requireAuthForAction && !requireAuthForAction()) return
    setResolvingReportId(ticket.id)
    try {
      await resolveReportedTicketBySupervisor({
        ticket,
        decision,
        supervisorId,
      })
      await onDataChanged?.()
    } catch (err) {
      console.error('Failed to resolve reported ticket:', err)
    } finally {
      setResolvingReportId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards + Read-only Security Alert Counter */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="إجمالي التذاكر"
          value={kpis.total}
          icon={Ticket}
          tone="indigo"
        />
        <KpiCard
          title="بانتظار الموافقة"
          value={kpis.awaitingApproval}
          icon={Clock}
          tone="purple"
        />
        <KpiCard
          title="تذاكر مُصعَّدة"
          value={kpis.escalated}
          icon={ShieldAlert}
          tone="rose"
        />
        <KpiCard
          title="معرضة لتجاوز SLA"
          value={kpis.slaAtRisk}
          icon={AlertTriangle}
          tone="amber"
        />
        <KpiCard
          title="تنبيهات النظام الأمنية"
          value={securityAlertCount}
          icon={Shield}
          tone="rose"
        />
      </section>

      {/* Customer Escalations (Reported Tickets) */}
      <section className="bg-white rounded-2xl border border-rose-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-rose-100 bg-rose-50/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                تذاكر مُبلّغ عنها من العملاء (Customer Escalations)
              </h2>
              <p className="text-xs text-slate-500">
                مراجعة شكاوى العملاء المصعدة مباشرة وتجاوز قرارات الرفض السابقة عند الحاجة
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-xs font-bold">
            {reportedTickets.length} تذكرة مصعدة
          </span>
        </div>

        {reportedTickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            لا توجد تذاكر مصعدة من العملاء حالياً.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reportedTickets.map((ticket) => {
              const order = ticket.order_id
                ? orders.find((o) => o.id === ticket.order_id)
                : null
              const prevApproval = approvalRequests.find(
                (a) => a.ticket_id === ticket.id
              )
              const isBusy = resolvingReportId === ticket.id

              return (
                <div
                  key={ticket.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-rose-50/20 transition"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-900 text-white">
                        {ticket.order_id || 'بدون رقم طلب'}
                      </span>
                      <IntentBadge intent={ticket.intent} />
                      <PriorityBadge priority={ticket.priority} />
                      <StatusBadge status={ticket.status} />
                    </div>
                    {ticket.report_reason && (
                      <p className="text-xs text-rose-900 bg-rose-50 px-3 py-2 rounded-lg border border-rose-200">
                        <strong>سبب إبلاغ العميل: </strong>
                        {ticket.report_reason}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                      {order && (
                        <span>
                          الطلب: <strong>{order.product}</strong> ({formatCurrencyEGP(order.amount)})
                        </span>
                      )}
                      {prevApproval && (
                        <span>
                          آخر قرار موافقة: <strong>{prevApproval.status}</strong> ({prevApproval.reason})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleResolveReported(ticket, 'Resolved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>اعتماد الحل / الاسترداد</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleResolveReported(ticket, 'Closed')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>إغلاق نهائي</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Human-in-the-Loop Approval Queue */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              طابور الموافقات البشرية (Human-in-the-Loop)
            </h2>
            <p className="text-xs text-slate-500">
              مراجعة واعتماد أو رفض طلبات الاسترداد والإلغاء الحساسة
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 text-xs font-bold">
            {approvalRequests.filter((a) => a.status === 'Pending').length} قيد الانتظار
          </span>
        </div>

        {approvalRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            لا توجد طلبات موافقة مسجلة حالياً.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {approvalRequests.map((approval) => {
              const ticket = tickets.find((t) => t.id === approval.ticket_id)
              const order = ticket?.order_id
                ? orders.find((o) => o.id === ticket.order_id)
                : null
              const isPending = approval.status === 'Pending'
              const isBusy = processingId === approval.id

              return (
                <div
                  key={approval.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60 transition"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {ACTION_TYPE_LABELS[approval.action_type] ||
                          approval.action_type}
                      </span>
                      <ApprovalStatusBadge status={approval.status} />
                      {ticket && (
                        <>
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-900 text-white">
                            {ticket.order_id || 'بدون رقم طلب'}
                          </span>
                          <IntentBadge intent={ticket.intent} />
                          <PriorityBadge priority={ticket.priority} />
                          <StatusBadge status={ticket.status} />
                        </>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      <strong className="text-slate-900">السبب: </strong>
                      {approval.reason}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                      {order && (
                        <span>
                          قيمة الطلب:{' '}
                          <strong className="text-slate-900">
                            {formatCurrencyEGP(order.amount)}
                          </strong>{' '}
                          ({order.product})
                        </span>
                      )}
                      {approval.decided_at && (
                        <span>
                          تاريخ القرار: {formatDateTimeAr(approval.decided_at)}
                        </span>
                      )}
                    </div>
                  </div>

                  {isPending && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(approval, 'Approved')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>موافقة (Approve)</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(approval, 'Rejected')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>رفض وتصعيد (Reject)</span>
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Live Audit Log & Agent Actions Monitor */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                مراقبة الحوكمة وسجل التدقيق (Audit & Agent Actions)
              </h2>
              <p className="text-xs text-slate-500">
                تتبع كامل لكل تغييرات الحالة وإجراءات الوكلاء الذكيين
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveLogTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeLogTab === 'audit'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>سجل التدقيق ({auditLogs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveLogTab('actions')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeLogTab === 'actions'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>إجراءات الوكلاء ({agentActions.length})</span>
            </button>
          </div>
        </div>

        {activeLogTab === 'audit' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs min-w-[680px]">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-bold">الجهة (Actor)</th>
                  <th className="py-3 px-4 font-bold">الحدث (Event)</th>
                  <th className="py-3 px-4 font-bold">قبل (Before)</th>
                  <th className="py-3 px-4 font-bold">بعد (After)</th>
                  <th className="py-3 px-4 font-bold">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      لا توجد سجلات تدقيق بعد.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedAuditLog(log)}
                      className="cursor-pointer hover:bg-indigo-50/50 transition"
                      title="اضغط لعرض التفاصيل الكاملة"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {log.after_json?.actor_name
                          ? `${log.actor_type} - ${log.after_json.actor_name}`
                          : log.actor_type}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {log.event}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 max-w-xs truncate" dir="ltr">
                        {log.before_json ? JSON.stringify(log.before_json) : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700 max-w-xs truncate" dir="ltr">
                        {log.after_json ? JSON.stringify(log.after_json) : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{formatDateTimeAr(log.created_at)}</span>
                          <Eye className="w-3.5 h-3.5 text-indigo-500" />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs min-w-[680px]">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-bold">الوكيل (Agent)</th>
                  <th className="py-3 px-4 font-bold">الأداة (Tool)</th>
                  <th className="py-3 px-4 font-bold">بصمة الإدخال (Input Hash)</th>
                  <th className="py-3 px-4 font-bold">مفتاح التكرار (Idempotency)</th>
                  <th className="py-3 px-4 font-bold">النتيجة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agentActions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      لا توجد إجراءات وكلاء مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  agentActions.map((act) => (
                    <tr key={act.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {act.agent_name}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-indigo-700">
                        {act.tool_name}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500" dir="ltr">
                        {act.input_hash || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500" dir="ltr">
                        {act.idempotency_key || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                          {act.result_status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Audit Event Details Modal */}
      {selectedAuditLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  تفاصيل الحدث الكاملة (Audit Event Inspector)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {AUDIT_EVENT_LABELS[selectedAuditLog.event] ||
                    selectedAuditLog.event}
                </p>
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
                    رمز الحدث (Event Code):
                  </span>
                  <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                    {selectedAuditLog.event}
                  </span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1.5">
                  الحالة قبل التغيير (Before Snapshot):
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
                  الحالة بعد التغيير (After Snapshot):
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

function KpiCard({ title, value, icon: Icon, tone }) {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    purple: 'bg-purple-50 text-purple-600 border-purple-100',
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
    amber: 'bg-amber-50 text-amber-600 border-amber-100',
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center justify-between">
      <div>
        <span className="text-xs font-semibold text-slate-500 block">
          {title}
        </span>
        <span className="text-2xl font-extrabold text-slate-900 mt-1 block">
          {value}
        </span>
      </div>
      <div
        className={`w-11 h-11 rounded-xl border flex items-center justify-center ${
          tones[tone] || tones.indigo
        }`}
      >
        <Icon className="w-5 h-5" />
      </div>
    </div>
  )
}
