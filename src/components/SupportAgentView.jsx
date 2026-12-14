import { useState, useMemo, useEffect } from 'react'
import {
  Search,
  Package,
  AlertTriangle,
  BookOpen,
  Send,
  ShieldAlert,
  Lock,
  Bot,
  User,
  Headphones,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Clock,
  Ticket,
} from 'lucide-react'
import {
  sendSupportReply,
  requestSensitiveApproval,
  decideApprovalRequest,
  mapDatabaseError,
} from '../services/resolveApi'
import {
  StatusBadge,
  PriorityBadge,
  IntentBadge,
  SlaBadge,
  ApprovalStatusBadge,
} from './StatusBadge'
import {
  ACTION_TYPE_LABELS,
  formatCurrencyEGP,
  formatDateTimeAr,
  STATUS_CONFIG,
} from '../utils/formatters'

export function SupportAgentView({
  agentId,
  tickets,
  orders,
  customers,
  policies,
  messages,
  approvalRequests,
  onDataChanged,
  requireAuthForAction,
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedTicketId, setSelectedTicketId] = useState(
    tickets[0]?.id || null
  )
  const [mobilePane, setMobilePane] = useState('queue') // 'queue' | 'detail' on < lg screens
  const [activeAgentTab, setActiveAgentTab] = useState('tickets') // 'tickets' | 'approvals'
  const [decidingApprovalId, setDecidingApprovalId] = useState(null)
  const [approvalFeedback, setApprovalFeedback] = useState(null)

  // Composer state
  const [selectedPolicyId, setSelectedPolicyId] = useState('')
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)

  // Escalation modal / inline form state
  const [escalationType, setEscalationType] = useState(null) // 'Refund' | 'Cancellation' | null
  const [escalationReason, setEscalationReason] = useState('')
  const [submittingEscalation, setSubmittingEscalation] = useState(false)
  const [actionFeedback, setActionFeedback] = useState(null)

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        (t.order_id || '').toLowerCase().includes(q) ||
        (t.intent || '').toLowerCase().includes(q) ||
        (t.id || '').toLowerCase().includes(q)
      )
    })
  }, [tickets, statusFilter, searchQuery])

  useEffect(() => {
    if (!selectedTicketId && filteredTickets.length > 0) {
      setSelectedTicketId(filteredTickets[0].id)
    } else if (
      selectedTicketId &&
      !tickets.some((t) => t.id === selectedTicketId) &&
      tickets.length > 0
    ) {
      setSelectedTicketId(tickets[0].id)
    }
  }, [tickets, filteredTickets, selectedTicketId])

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || null,
    [tickets, selectedTicketId]
  )

  const linkedOrder = useMemo(() => {
    if (!selectedTicket?.order_id) return null
    return orders.find((o) => o.id === selectedTicket.order_id) || null
  }, [orders, selectedTicket])

  const linkedCustomer = useMemo(() => {
    if (!selectedTicket?.customer_id) return null
    return customers.find((c) => c.id === selectedTicket.customer_id) || null
  }, [customers, selectedTicket])

  const ticketMessages = useMemo(() => {
    if (!selectedTicket) return []
    return messages.filter((m) => m.ticket_id === selectedTicket.id)
  }, [messages, selectedTicket])

  const pendingApproval = useMemo(() => {
    if (!selectedTicket) return null
    return approvalRequests.find(
      (a) => a.ticket_id === selectedTicket.id && a.status === 'Pending'
    )
  }, [approvalRequests, selectedTicket])

  const selectedPolicy = useMemo(
    () => policies.find((p) => p.id === selectedPolicyId) || null,
    [policies, selectedPolicyId]
  )

  function handlePolicyChange(policyId) {
    setSelectedPolicyId(policyId)
    const pol = policies.find((p) => p.id === policyId)
    if (pol && !replyText.trim()) {
      setReplyText(
        `أهلاً بحضرتك، بخصوص طلبك (${selectedTicket?.order_id || 'بدون رقم'}): ${pol.content}`
      )
    }
  }

  async function handleSendReply(e) {
    e.preventDefault()
    if (requireAuthForAction && !requireAuthForAction()) return
    if (!selectedTicket || !replyText.trim()) return

    setSendingReply(true)
    setActionFeedback(null)
    try {
      await sendSupportReply({
        ticket: selectedTicket,
        content: replyText,
        policyId: selectedPolicyId || null,
        agentId,
      })
      setReplyText('')
      setSelectedPolicyId('')
      setActionFeedback({
        type: 'success',
        text: 'تم إرسال الرد وتحديث حالة التذكرة إلى "قيد المعالجة" (In Progress).',
      })
      await onDataChanged?.()
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: mapDatabaseError(err).message || 'فشل إرسال الرد.',
      })
    } finally {
      setSendingReply(false)
    }
  }

  async function handleAgentApprovalDecision(approval, decision, orderAmount) {
    if (requireAuthForAction && !requireAuthForAction()) return
    const ticket = tickets.find((t) => t.id === approval.ticket_id) || null
    setDecidingApprovalId(approval.id)
    setApprovalFeedback(null)
    try {
      await decideApprovalRequest({
        approval,
        ticket,
        decision,
        supervisorId: agentId,
        activeRole: 'Support Agent',
        orderAmount,
      })
      setApprovalFeedback({
        type: 'success',
        text:
          decision === 'Approved'
            ? 'تم اعتماد الطلب منخفض القيمة بنجاح وتحديث حالة التذكرة.'
            : 'تم رفض الطلب وتصعيد التذكرة.',
      })
      await onDataChanged?.()
    } catch (err) {
      setApprovalFeedback({
        type: 'error',
        text: mapDatabaseError(err).message,
      })
    } finally {
      setDecidingApprovalId(null)
    }
  }

  async function handleConfirmEscalation(e) {
    e.preventDefault()
    if (requireAuthForAction && !requireAuthForAction()) return
    if (!selectedTicket || !escalationType || !escalationReason.trim()) return

    setSubmittingEscalation(true)
    setActionFeedback(null)
    try {
      await requestSensitiveApproval({
        ticket: selectedTicket,
        actionType: escalationType,
        reason: escalationReason,
        agentId,
      })
      setEscalationType(null)
      setEscalationReason('')
      setActionFeedback({
        type: 'success',
        text: 'تم إرسال طلب الموافقة للمشرف وتعليق التنفيذ لحين المراجعة.',
      })
      await onDataChanged?.()
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: mapDatabaseError(err).message || 'فشل إنشاء طلب الموافقة.',
      })
    } finally {
      setSubmittingEscalation(false)
    }
  }

  const isMissingOrMismatchedOrder =
    selectedTicket &&
    (!selectedTicket.order_id ||
      (Array.isArray(selectedTicket.missing_fields) &&
        selectedTicket.missing_fields.includes('order_id')) ||
      !linkedOrder)

  const isBlockedByApproval =
    selectedTicket?.status === 'Awaiting Approval' || Boolean(pendingApproval)

  const pendingApprovalsCount = useMemo(
    () => approvalRequests.filter((a) => a.status === 'Pending').length,
    [approvalRequests]
  )

  return (
    <div className="space-y-4">
      {/* Agent Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveAgentTab('tickets')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeAgentTab === 'tickets'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Ticket className="w-4 h-4" />
            <span>مساحة التذاكر ({tickets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveAgentTab('approvals')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeAgentTab === 'approvals'
                ? 'bg-purple-700 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>طلبات الموافقة المعلقة ({pendingApprovalsCount})</span>
          </button>
        </div>
        <span className="hidden md:inline-block text-[11px] text-slate-400 px-2">
          الحد التلقائي للأخصائي: ≤ 1,000 ج.م (أعلى من ذلك يُحال للمشرف)
        </span>
      </div>

      {activeAgentTab === 'approvals' ? (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                طلبات الموافقة المعلقة وسجل القرارات
              </h2>
              <p className="text-xs text-slate-500">
                متابعة طلبات الاسترداد والإلغاء: يمكن اعتماد الطلبات منخفضة القيمة (≤ 1,000 ج.م) أو إحالة المبالغ الأعلى للمشرف
              </p>
            </div>
          </div>

          {approvalFeedback && (
            <div
              className={`m-4 flex items-center gap-2 p-3 rounded-xl text-xs border ${
                approvalFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{approvalFeedback.text}</span>
            </div>
          )}

          {approvalRequests.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              لا توجد طلبات موافقة مسجلة حالياً.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {approvalRequests.map((approval) => {
                const ticket = tickets.find((t) => t.id === approval.ticket_id)
                const order = ticket?.order_id
                  ? orders.find((o) => o.id === ticket.order_id)
                  : null
                const orderAmount = order ? Number(order.amount) : null
                const isLowTierEligible =
                  approval.status === 'Pending' &&
                  typeof orderAmount === 'number' &&
                  orderAmount > 0 &&
                  orderAmount <= 1000
                const isBusy = decidingApprovalId === approval.id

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
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-900 text-white">
                            {ticket.order_id || 'بدون رقم طلب'}
                          </span>
                        )}
                        {order && (
                          <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                            {formatCurrencyEGP(order.amount)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700">
                        <strong className="text-slate-900">السبب: </strong>
                        {approval.reason}
                      </p>
                      {approval.decided_at && (
                        <p className="text-[11px] text-slate-400">
                          تاريخ القرار: {formatDateTimeAr(approval.decided_at)}
                        </p>
                      )}
                    </div>

                    {approval.status === 'Pending' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isLowTierEligible ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAgentApprovalDecision(
                                  approval,
                                  'Approved',
                                  orderAmount
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>اعتماد (≤ 1000 ج.م)</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAgentApprovalDecision(
                                  approval,
                                  'Rejected',
                                  orderAmount
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>رفض</span>
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold">
                            <Lock className="w-3.5 h-3.5" />
                            <span>بانتظار موافقة المشرف</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Ticket Queue Pane */}
      <aside
        className={`lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[calc(100vh-140px)] ${
          mobilePane === 'detail' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/70">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              قائمة التذاكر ({filteredTickets.length})
            </h2>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم الطلب أو التصنيف..."
              className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">كل الحالات</option>
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
              <option key={key} value={key}>
                {cfg.label} ({key})
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              لا توجد تذاكر مطابقة للبحث.
            </div>
          ) : (
            filteredTickets.map((ticket) => {
              const isSelected = ticket.id === selectedTicketId
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedTicketId(ticket.id)
                    setActionFeedback(null)
                    setEscalationType(null)
                    setMobilePane('detail')
                  }}
                  className={`w-full text-start p-4 transition hover:bg-slate-50 space-y-2 ${
                    isSelected
                      ? 'bg-indigo-50/70 border-s-4 border-s-indigo-600'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {ticket.order_id || 'بدون رقم طلب'}
                    </span>
                    <PriorityBadge priority={ticket.priority} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <IntentBadge intent={ticket.intent} />
                    <StatusBadge status={ticket.status} />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <SlaBadge slaDueAt={ticket.sla_due_at} status={ticket.status} />
                    <span className="text-[11px] font-mono text-slate-400">
                      #{ticket.id.slice(0, 6)}
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </aside>

      {/* Ticket Detail & Resolution Pane */}
      <main
        className={`lg:col-span-8 space-y-4 ${
          mobilePane === 'queue' ? 'hidden lg:block' : 'block'
        }`}
      >
        <div className="lg:hidden">
          <button
            type="button"
            onClick={() => setMobilePane('queue')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة لقائمة التذاكر</span>
          </button>
        </div>
        {!selectedTicket ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
            اختر تذكرة من القائمة لعرض التفاصيل والرد على العميل.
          </div>
        ) : (
          <>
            {/* Ticket Header & Linked Order */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-extrabold text-slate-900 font-mono">
                      {selectedTicket.order_id || 'تذكرة بدون رقم طلب'}
                    </h2>
                    <StatusBadge status={selectedTicket.status} />
                    <PriorityBadge priority={selectedTicket.priority} />
                    <IntentBadge intent={selectedTicket.intent} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    العميل:{' '}
                    <span className="font-semibold text-slate-700">
                      {linkedCustomer?.display_name || 'عميل غير مسجل'}
                    </span>{' '}
                    {linkedCustomer?.phone_masked && (
                      <span className="font-mono text-slate-400">
                        ({linkedCustomer.phone_masked})
                      </span>
                    )}
                  </p>
                </div>
                <SlaBadge
                  slaDueAt={selectedTicket.sla_due_at}
                  status={selectedTicket.status}
                />
              </div>

              {/* Linked Order Card or Warning */}
              {isMissingOrMismatchedOrder ? (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {!selectedTicket.order_id
                        ? 'رقم الطلب مفقود (Missing order_id)'
                        : `لم يتم العثور على طلب مطابق للرقم (${selectedTicket.order_id})`}
                    </p>
                    <p className="text-amber-700 mt-0.5">
                      يرجى طلب رقم الطلب الصحيح من العميل قبل تنفيذ أي إجراء مالي أو تعديل على الشحنة.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div>
                    <span className="block text-[11px] text-slate-500">المنتج</span>
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1 mt-0.5">
                      <Package className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate">{linkedOrder.product}</span>
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">قيمة الطلب</span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">
                      {formatCurrencyEGP(linkedOrder.amount)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">
                      حالة الطلب / المتوقع
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">
                      {linkedOrder.order_status} ({linkedOrder.expected_date || '—'})
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">حالة التتبع</span>
                    <span className="text-xs font-semibold text-indigo-700 mt-0.5 block">
                      {linkedOrder.tracking_status || '—'}
                    </span>
                  </div>
                </div>
              )}

              {/* Sensitive Action Escalation Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {isBlockedByApproval ? (
                  <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 text-xs font-semibold w-full">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      التنفيذ الحساس معلّق: التذكرة بانتظار قرار المشرف (
                      {pendingApproval?.action_type || 'Sensitive Action'}).
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEscalationType('Refund')
                        setEscalationReason('')
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>طلب موافقة استرداد (Refund)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEscalationType('Cancellation')
                        setEscalationReason('')
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>طلب موافقة إلغاء (Cancellation)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Escalation Reason Form */}
              {escalationType && !isBlockedByApproval && (
                <form
                  onSubmit={handleConfirmEscalation}
                  className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-900">
                      تصعيد إجراء حساس للمشرف:{' '}
                      {escalationType === 'Refund' ? 'استرداد مبلغ' : 'إلغاء طلب'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEscalationType(null)}
                      className="text-xs text-slate-500 hover:text-slate-700"
                    >
                      إلغاء
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={escalationReason}
                    onChange={(e) => setEscalationReason(e.target.value)}
                    placeholder="اكتب سبب طلب الموافقة بوضوح للمشرف..."
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <button
                    type="submit"
                    disabled={submittingEscalation}
                    className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition"
                  >
                    {submittingEscalation
                      ? 'جاري الإرسال...'
                      : 'تأكيد وإرسال للمشرف'}
                  </button>
                </form>
              )}
            </div>

            {/* Conversation Thread */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                سجل المحادثة ({ticketMessages.length})
              </h3>
              <div className="space-y-3 max-h-72 overflow-y-auto pe-1">
                {ticketMessages.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد رسائل بعد.</p>
                ) : (
                  ticketMessages.map((msg) => {
                    const isCustomer = msg.sender_type === 'Customer'
                    const Icon = isCustomer
                      ? User
                      : msg.sender_type === 'Agent'
                        ? Bot
                        : Headphones
                    return (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                          isCustomer
                            ? 'bg-slate-50 border-slate-200 text-slate-800'
                            : 'bg-indigo-50/60 border-indigo-100 text-slate-900'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5 font-bold text-slate-800">
                            <Icon className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{msg.sender_type}</span>
                            {msg.policy_id && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-700 font-mono text-[11px]">
                                <BookOpen className="w-3 h-3" />
                                {msg.policy_id}
                              </span>
                            )}
                          </div>
                          {msg.created_at && (
                            <span className="text-[11px] text-slate-400">
                              {formatDateTimeAr(msg.created_at)}
                            </span>
                          )}
                        </div>
                        <p>{msg.content}</p>
                      </div>
                    )
                  })
                )}
              </div>

              {/* Grounded Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="pt-4 border-t border-slate-100 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-indigo-600" />
                    <span>مُنشئ الرد المعتمد بالسياسات (Grounded Reply)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    إرسال الرد يحدّث الحالة إلى In Progress
                  </span>
                </div>

                <select
                  value={selectedPolicyId}
                  onChange={(e) => handlePolicyChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- اختر سياسة رسمية للاستشهاد بها (اختياري) --</option>
                  {policies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      [{pol.id}] {pol.title} ({pol.version})
                    </option>
                  ))}
                </select>

                {selectedPolicy && (
                  <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 text-[11px] text-indigo-900 flex items-start justify-between gap-3">
                    <div>
                      <span className="font-bold block mb-0.5">
                        نص السياسة ({selectedPolicy.id}):
                      </span>
                      <p>{selectedPolicy.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setReplyText((prev) =>
                          prev
                            ? `${prev}\n\nوفقاً لـ (${selectedPolicy.id}): ${selectedPolicy.content}`
                            : selectedPolicy.content
                        )
                      }
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 font-bold hover:bg-indigo-100 transition"
                    >
                      إدراج النص
                    </button>
                  </div>
                )}

                <textarea
                  rows={3}
                  required
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="اكتب ردك للعميل هنا..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                {actionFeedback && (
                  <div
                    className={`flex items-center gap-2 p-3 rounded-xl text-xs border ${
                      actionFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{actionFeedback.text}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {sendingReply ? 'جاري الإرسال...' : 'إرسال الرد المعتمد'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </main>
    </div>
      )}
    </div>
  )
}
