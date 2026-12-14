import { useState, useMemo } from 'react'
import {
  Send,
  PackageSearch,
  MessageSquareText,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  FileWarning,
} from 'lucide-react'
import { submitCustomerTicket } from '../services/resolveApi'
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
  tickets,
  messages,
  onDataChanged,
}) {
  const [orderId, setOrderId] = useState('')
  const [messageText, setMessageText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const customerTickets = useMemo(() => {
    return tickets.filter((t) => !customerId || t.customer_id === customerId)
  }, [tickets, customerId])

  async function handleSubmit(e) {
    e.preventDefault()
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
      setFeedback({
        type: 'error',
        text: err.message || 'تعذر إرسال الطلب، يرجى المحاولة مرة أخرى.',
      })
    } finally {
      setSubmitting(false)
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
            {customerTickets.map((ticket) => {
              const ticketMsgs = messages.filter((m) => m.ticket_id === ticket.id)
              const hasMissingOrderId =
                Array.isArray(ticket.missing_fields) &&
                ticket.missing_fields.includes('order_id')

              return (
                <div
                  key={ticket.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-indigo-200 transition space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                        {ticket.order_id || 'بدون رقم طلب'}
                      </span>
                      <IntentBadge intent={ticket.intent} />
                      <PriorityBadge priority={ticket.priority} />
                    </div>
                    <div className="flex items-center gap-2">
                      <SlaBadge slaDueAt={ticket.sla_due_at} status={ticket.status} />
                      <StatusBadge status={ticket.status} />
                    </div>
                  </div>

                  {hasMissingOrderId && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                      <FileWarning className="w-4 h-4 shrink-0" />
                      <span>
                        تنبيه: ينقص هذه التذكرة <strong>رقم الطلب (order_id)</strong> لتسريع الفحص.
                      </span>
                    </div>
                  )}

                  {/* Conversation preview */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {ticketMsgs.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-3 rounded-xl text-xs leading-relaxed ${
                          msg.sender_type === 'Customer'
                            ? 'bg-slate-50 text-slate-800 border border-slate-200/70'
                            : 'bg-indigo-50/70 text-indigo-950 border border-indigo-100'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1 text-[11px] font-bold">
                          <span>
                            {msg.sender_type === 'Customer'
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
                        <p>{msg.content}</p>
                      </div>
                    ))}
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
