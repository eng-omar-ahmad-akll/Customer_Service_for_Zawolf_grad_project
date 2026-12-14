export const INTENT_LABELS = {
  'Late Delivery': 'تأخير توصيل',
  'Order Status': 'حالة الطلب',
  Return: 'إرجاع منتج',
  Exchange: 'استبدال منتج',
  Refund: 'استرداد مبلغ',
  Unknown: 'غير محدد',
}

export const PRIORITY_CONFIG = {
  Critical: {
    label: 'حرج',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-600',
  },
  High: {
    label: 'عالي',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  Medium: {
    label: 'متوسط',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  Low: {
    label: 'منخفض',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  },
}

export const STATUS_CONFIG = {
  New: {
    label: 'جديد',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  Triaged: {
    label: 'تم التصنيف',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  'Waiting for Information': {
    label: 'بانتظار بيانات',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  'In Progress': {
    label: 'قيد المعالجة',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  'Awaiting Approval': {
    label: 'بانتظار موافقة المشرف',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  Escalated: {
    label: 'مُصعَّد',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  Resolved: {
    label: 'تم الحل',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  Closed: {
    label: 'مغلق',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
  },
}

export const APPROVAL_STATUS_CONFIG = {
  Pending: {
    label: 'قيد الانتظار',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  Approved: {
    label: 'تمت الموافقة',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  Rejected: {
    label: 'مرفوض',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  Expired: {
    label: 'منتهي الصلاحية',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

export const ACTION_TYPE_LABELS = {
  Refund: 'طلب استرداد مبلغ',
  Cancellation: 'طلب إلغاء طلب',
  'Sensitive Edit': 'تعديل بيانات حساسة',
}

export function formatCurrencyEGP(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '—'
  }
  return `${Number(amount).toLocaleString('ar-EG')} ج.م`
}

export function formatDateTimeAr(isoString) {
  if (!isoString) return '—'
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(isoString))
  } catch {
    return isoString
  }
}

export function getSlaStatus(slaDueAt, ticketStatus) {
  if (!slaDueAt) {
    return { label: 'غير محدد', isAtRisk: false, isBreached: false, tone: 'slate' }
  }
  if (ticketStatus === 'Resolved' || ticketStatus === 'Closed') {
    return { label: 'مكتمل', isAtRisk: false, isBreached: false, tone: 'emerald' }
  }

  const diffMs = new Date(slaDueAt).getTime() - Date.now()
  if (diffMs <= 0) {
    const overdueHours = Math.max(1, Math.round(Math.abs(diffMs) / (1000 * 60 * 60)))
    return {
      label: `متأخر (${overdueHours} س)`,
      isAtRisk: true,
      isBreached: true,
      tone: 'rose',
    }
  }

  const totalMinutes = Math.floor(diffMs / (1000 * 60))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  const isAtRisk = diffMs < 2 * 60 * 60 * 1000 // < 2 hours
  const label = hours > 0 ? `متبقي ${hours} س ${minutes} د` : `متبقي ${minutes} د`

  return {
    label,
    isAtRisk,
    isBreached: false,
    tone: isAtRisk ? 'amber' : 'emerald',
  }
}
