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
  ShieldCheck,
  LayoutDashboard,
} from 'lucide-react'
import { decideApprovalRequest } from '../services/resolveApi'
import { SocSecurityPanel } from './SocSecurityPanel'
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
}) {
  const [processingId, setProcessingId] = useState(null)
  const [activeSubTab, setActiveSubTab] = useState('operations') // 'operations' | 'soc'
  const [activeLogTab, setActiveLogTab] = useState('audit') // 'audit' | 'actions'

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

  return (
    <div className="space-y-6">
      {/* Supervisor Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('operations')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeSubTab === 'operations'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>العمليات والموافقات البشرية</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('soc')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeSubTab === 'soc'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>SOC & الأمن السيبراني</span>
            {securityAlertCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white">
                {securityAlertCount}
              </span>
            )}
          </button>
        </div>
        <span className="hidden md:inline-block text-[11px] text-slate-400 px-2">
          مركز حوكمة الذكاء الاصطناعي والأمن السيبراني
        </span>
      </div>

      {activeSubTab === 'soc' ? (
        <SocSecurityPanel auditLogs={auditLogs} />
      ) : (
        <>
          {/* KPI Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {log.actor_type}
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
                        {formatDateTimeAr(log.created_at)}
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
        </>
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
