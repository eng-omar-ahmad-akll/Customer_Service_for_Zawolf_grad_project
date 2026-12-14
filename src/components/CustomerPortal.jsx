import { useState, useMemo } from 'react'
import {
  Send,
  PackageSearch,
  MessageSquareText,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  FileWarning,
  Pencil,
  Trash2,
  Save,
  X,
  Flag,
} from 'lucide-react'
import {
  submitCustomerTicket,
  updateCustomerTicket,
  deleteCustomerTicket,
  reportCustomerTicket,
  mapDatabaseError,
} from '../services/resolveApi'
import {
  StatusBadge,
  PriorityBadge,
  IntentBadge,
  SlaBadge,
} from './StatusBadge'
import { formatDateTimeAr } from '../utils/formatters'

const QUICK_EXAMPLES = [
  {
    label: 'تأخير شحنة',
    orderId: 'WR-1042',
    message: 'السلام عليكم، الطلب رقم WR-1042 متأخر عن ميعاده ومحدش تواصل معايا من شركة الشحن.',
  },
  {
    label: 'طلب استرداد مبلغ',
    orderId: 'WR-1089',
    message: 'المنتج وصل وفيه عيب صناعة وعايز أسترد فلوسي لو سمحت.',
  },
  {
    label: 'استفسار بدون رقم طلب',
    orderId: '',
    message: 'لو سمحت عايز أعرف طلبي هيوصل امتى؟',
  },
]

export function CustomerPortal({
  customerId,
  actorName = 'عميل',
  tickets,
  messages,
  onDataChanged,
  requireAuthForAction,
}) {
  const [orderId, setOrderId] = useState('')
  const [messageText, setMessageText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  // Inline edit state + immediate UI override cache
  const [editingTicketId, setEditingTicketId] = useState(null)
  const [editOrderId, setEditOrderId] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editedOverrides, setEditedOverrides] = useState({})

  // Inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [ticketActionFeedback, setTicketActionFeedback] = useState(null)

  // Direct escalation (Report Ticket) state
  const [reportingTicketId, setReportingTicketId] = useState(null)
  const [reportReason, setReportReason] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)

  const customerTickets = useMemo(() => {
    return tickets.filter((t) => !customerId || t.customer_id === customerId)
  }, [tickets, customerId])

  async function handleSubmit(e) {
    e.preventDefault()
    if (requireAuthForAction && !requireAuthForAction()) return
    if (!messageText.trim()) return

    setSubmitting(true)
    setFeedback(null)
    try {
      const { ticket } = await submitCustomerTicket({
        customerId,
        orderId,
        messageText,
      })

      const isMissingOrder = !orderId.trim()
      setFeedback({
        type: isMissingOrder ? 'warning' : 'success',
        text: isMissingOrder
          ? `تم استلام تذكرتك (${ticket.id.slice(0, 8)})، لكنها بانتظار رقم الطلب ليتمكن فريق الدعم من متابعتها.`
          : `تم تسجيل تذكرتك بنجاح للطلب ${ticket.order_id} وتصنيفها تلقائياً!`,
      })
      setOrderId('')
      setMessageText('')
      await onDataChanged?.()
    } catch (err) {
      const friendlyErr = mapDatabaseError(err)
      setFeedback({
        type: 'error',
        text: friendlyErr.message || 'تعذر إرسال الطلب، يرجى المحاولة مرة أخرى.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  function startEditTicket(ticket, primaryMessage) {
    if (requireAuthForAction && !requireAuthForAction()) return
    setConfirmDeleteId(null)
    setTicketActionFeedback(null)
    setEditingTicketId(ticket.id)
    setEditOrderId(ticket.order_id || '')
    setEditDescription(
      ticket.description ||
        primaryMessage?.content ||
        primaryMessage?.text ||
        primaryMessage?.message ||
        ''
    )
  }

  async function handleSaveEdit(e, ticket, primaryMessage) {
    e.preventDefault()
    if (requireAuthForAction && !requireAuthForAction()) return
    if (!editDescription.trim()) return

    setSavingEdit(true)
    setTicketActionFeedback(null)
    try {
      const updated = await updateCustomerTicket(
        ticket.id,
        { description: editDescription, order_id: editOrderId },
        actorName,
        {
          customerId,
          previousOrderId: ticket.order_id || null,
          previousDescription: primaryMessage?.content || ticket.description || '',
          previousStatus: ticket.status,
        }
      )
      setEditedOverrides((prev) => ({
        ...prev,
        [ticket.id]: {
          order_id: updated.order_id,
          description: updated.description,
        },
      }))
      setEditingTicketId(null)
      setTicketActionFeedback({
        type: 'success',
        ticketId: ticket.id,
        text: 'تم تحديث التذكرة وتسجيل التعديل في سجل المراجعة.',
      })
      await onDataChanged?.()
    } catch (err) {
      const friendlyErr = mapDatabaseError(err)
      setTicketActionFeedback({
        type: 'error',
        ticketId: ticket.id,
        text: friendlyErr.message,
      })
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleConfirmDelete(ticket, primaryMessage) {
    if (requireAuthForAction && !requireAuthForAction()) return
    setDeletingId(ticket.id)
    setTicketActionFeedback(null)
    try {
      await deleteCustomerTicket(
        ticket.id,
        {
          customer_id: ticket.customer_id,
          order_id: ticket.order_id,
          status: ticket.status,
          description: primaryMessage?.content || '',
        },
        actorName
      )
      setConfirmDeleteId(null)
      setFeedback({
        type: 'success',
        text: 'تم حذف التذكرة وتسجيل العملية في سجل المراجعة.',
      })
      await onDataChanged?.()
    } catch (err) {
      const friendlyErr = mapDatabaseError(err)
      setTicketActionFeedback({
        type: 'error',
        ticketId: ticket.id,
        text: friendlyErr.message,
      })
    } finally {
      setDeletingId(null)
    }
  }

  async function handleSubmitReport(e, ticket) {
    e.preventDefault()
    if (requireAuthForAction && !requireAuthForAction()) return
    if (!reportReason.trim()) return
    setSubmittingReport(true)
    setTicketActionFeedback(null)
    try {
      await reportCustomerTicket(ticket.id, reportReason, actorName, {
        status: ticket.status,
        order_id: ticket.order_id,
      })
      setReportingTicketId(null)
      setReportReason('')
      setTicketActionFeedback({
        type: 'success',
        ticketId: ticket.id,
        text: 'تم تصعيد التذكرة مباشرة إلى المشرف للمراجعة.',
      })
      await onDataChanged?.()
    } catch (err) {
      setTicketActionFeedback({
        type: 'error',
        ticketId: ticket.id,
        text: mapDatabaseError(err).message,
      })
    } finally {
      setSubmittingReport(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left / Right in RTL: Ticket Submission Form */}
      <section className="lg:col-span-5">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 bg-gradient-to-l from-indigo-50/70 to-white">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                <MessageSquareText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  تقديم شكوى أو استفسار جديد
                </h2>
                <p className="text-xs text-slate-500">
                  اكتب مشكلتك بالعامية المصرية وهيتم توجيهها فوراً للوكيل الذكي
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            {/* Quick example chips */}
            <div>
              <span className="block text-xs font-semibold text-slate-500 mb-2">
                أمثلة سريعة للتجربة:
              </span>
              <div className="flex flex-wrap gap-2">
                {QUICK_EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setOrderId(ex.orderId)
                      setMessageText(ex.message)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 transition"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{ex.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="customer-order-id"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                رقم الطلب (اختياري)
              </label>
              <div className="relative">
                <PackageSearch className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="customer-order-id"
                  type="text"
                  dir="ltr"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="WR-1042"
                  className="w-full pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-right font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                لو مش معاك رقم الطلب سيبه فاضي وهيتم طلبه لاحقاً.
              </p>
            </div>

            <div>
              <label
                htmlFor="customer-issue-msg"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                تفاصيل المشكلة
              </label>
              <textarea
                id="customer-issue-msg"
                rows={4}
                required
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="مثال: الاوردر WR-1042 متأخر بقاله يومين ومحدش كلمني..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {feedback && (
              <div
                className={`flex items-start gap-2.5 p-3.5 rounded-xl text-xs border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : feedback.type === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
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

            <button
              type="submit"
              disabled={submitting || !messageText.trim()}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm transition shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'جاري إرسال الطلب...' : 'إرسال الطلب الآن'}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Customer's Submitted Tickets */}
      <section className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              طلباتي وتذاكر الدعم ({customerTickets.length})
            </h2>
            <p className="text-xs text-slate-500">
              متابعة لحظية لحالة كل تذكرة والردود المعتمدة من فريق الدعم
            </p>
          </div>
        </div>

        {customerTickets.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500 text-sm">
            لا توجد تذاكر مسجلة حتى الآن. يمكنك إرسال أول استفسار من النموذج الجانبي.
          </div>
        ) : (
          <div className="space-y-3">
            {customerTickets.map((rawTicket) => {
              const override = editedOverrides[rawTicket.id]
              const ticket = override
                ? { ...rawTicket, ...override }
                : rawTicket
              const ticketMsgs = messages.filter((m) => m.ticket_id === ticket.id)
              const primaryCustomerMsg = ticketMsgs.find(
                (m) => (m.sender_type || '').toLowerCase() === 'customer'
              ) || ticketMsgs[0]
              const hasMissingOrderId =
                Array.isArray(ticket.missing_fields) &&
                ticket.missing_fields.includes('order_id')

              const normalizedStatus = (ticket.status || '').toLowerCase()
              const canEdit = normalizedStatus !== 'closed'
              const canReport =
                ['resolved', 'closed', 'rejected'].includes(normalizedStatus) &&
                !ticket.is_reported
              const isEditing = editingTicketId === ticket.id
              const isConfirmingDelete = confirmDeleteId === ticket.id
              const isDeleting = deletingId === ticket.id
              const isReporting = reportingTicketId === ticket.id

              return (
                <div
                  key={ticket.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm hover:border-indigo-200 transition space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                        {ticket.order_id || 'بدون رقم طلب'}
                      </span>
                      <IntentBadge intent={ticket.intent} />
                      <PriorityBadge priority={ticket.priority} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SlaBadge slaDueAt={ticket.sla_due_at} status={ticket.status} />
                      <StatusBadge status={ticket.status} />
                    </div>
                  </div>

                  {/* Customer Edit / Delete Controls */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {canEdit && !isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditTicket(ticket, primaryCustomerMsg)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>تعديل التذكرة</span>
                      </button>
                    )}
                    {canReport && !isReporting && (
                      <button
                        type="button"
                        onClick={() => {
                          if (requireAuthForAction && !requireAuthForAction()) return
                          setEditingTicketId(null)
                          setConfirmDeleteId(null)
                          setTicketActionFeedback(null)
                          setReportingTicketId(ticket.id)
                          setReportReason('')
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition"
                      >
                        <Flag className="w-3 h-3" />
                        <span>تصعيد / إبلاغ المشرف</span>
                      </button>
                    )}
                    {!isConfirmingDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          if (requireAuthForAction && !requireAuthForAction()) return
                          setEditingTicketId(null)
                          setTicketActionFeedback(null)
                          setConfirmDeleteId(ticket.id)
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>حذف التذكرة</span>
                      </button>
                    )}
                  </div>

                  {ticketActionFeedback &&
                    ticketActionFeedback.ticketId === ticket.id && (
                      <div
                        className={`flex items-start gap-2 p-3 rounded-xl text-xs border ${
                          ticketActionFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        {ticketActionFeedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>{ticketActionFeedback.text}</span>
                      </div>
                    )}

                  {/* Inline Delete Confirmation */}
                  {isConfirmingDelete && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5 text-xs">
                      <p className="font-bold text-rose-900">
                        هل أنت متأكد من حذف هذه التذكرة؟ سيتم تسجيل عملية الحذف في سجل المراجعة.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleConfirmDelete(ticket, primaryCustomerMsg)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isDeleting ? 'جاري الحذف...' : 'تأكيد الحذف'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>إلغاء</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Edit Form */}
                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, ticket, primaryCustomerMsg)}
                      className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-3"
                    >
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          رقم الطلب (اختياري)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editOrderId}
                          onChange={(e) => setEditOrderId(e.target.value)}
                          placeholder="WR-1042"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-right focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          تفاصيل المشكلة
                        </label>
                        <textarea
                          rows={3}
                          required
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={savingEdit || !editDescription.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => setEditingTicketId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>إلغاء</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Report / Escalation Form */}
                  {isReporting && (
                    <form
                      onSubmit={(e) => handleSubmitReport(e, ticket)}
                      className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5"
                    >
                      <label className="block text-xs font-bold text-amber-900">
                        سبب التصعيد المباشر للمشرف:
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        placeholder="مثال: تم رفض الاسترداد رغم تأخر الشحنة..."
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={submittingReport || !reportReason.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold transition"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>{submittingReport ? 'جاري التصعيد...' : 'إرسال للمشرف'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={submittingReport}
                          onClick={() => setReportingTicketId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>إلغاء</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {ticket.is_reported && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                      <Flag className="w-4 h-4 shrink-0" />
                      <span>
                        تم تصعيد التذكرة للمشرف: <strong>{ticket.report_reason || 'قيد المراجعة'}</strong>
                      </span>
                    </div>
                  )}

                  {hasMissingOrderId && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                      <FileWarning className="w-4 h-4 shrink-0" />
                      <span>
                        تنبيه: ينقص هذه التذكرة رقم الطلب لتسريع الفحص.
                      </span>
                    </div>
                  )}

                  {/* Conversation preview */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {ticketMsgs.length === 0 && ticket.description ? (
                      <div className="p-3 rounded-xl text-xs leading-relaxed bg-slate-50 text-slate-800 border border-slate-200/70">
                        <div className="flex items-center justify-between mb-1 text-[11px] font-bold">
                          <span>رسالتك</span>
                        </div>
                        <p>{ticket.description}</p>
                      </div>
                    ) : (
                      ticketMsgs.map((msg) => {
                        const isPrimaryCustomer =
                          primaryCustomerMsg && msg.id === primaryCustomerMsg.id
                        const rawText =
                          msg.content ?? msg.text ?? msg.message ?? ''
                        const displayText = isPrimaryCustomer
                          ? override?.description ||
                            ticket.description ||
                            rawText
                          : rawText

                        return (
                          <div
                            key={msg.id}
                            className={`p-3 rounded-xl text-xs leading-relaxed ${
                              (msg.sender_type || '').toLowerCase() === 'customer'
                                ? 'bg-slate-50 text-slate-800 border border-slate-200/70'
                                : 'bg-indigo-50/70 text-indigo-950 border border-indigo-100'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1 text-[11px] font-bold">
                              <span>
                                {(msg.sender_type || '').toLowerCase() === 'customer'
                                  ? 'رسالتك'
                                  : msg.sender_type === 'Agent'
                                    ? 'الوكيل الذكي'
                                    : 'فريق الدعم البشري'}
                              </span>
                              <div className="flex items-center gap-2">
                                {msg.policy_id && (
                                  <span className="font-mono px-1.5 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200">
                                    {msg.policy_id}
                                  </span>
                                )}
                                {msg.created_at && (
                                  <span className="text-slate-400 font-normal">
                                    {formatDateTimeAr(msg.created_at)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <p>{displayText}</p>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
