import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react'
import {
  INTENT_LABELS,
  PRIORITY_CONFIG,
  STATUS_CONFIG,
  APPROVAL_STATUS_CONFIG,
  getSlaStatus,
} from '../utils/formatters'

export function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || {
    label: status || 'غير معروف',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  }
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.badgeClass}`}
    >
      {cfg.label}
    </span>
  )
}

export function PriorityBadge({ priority }) {
  const cfg = PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.Medium
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${cfg.badgeClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotClass}`} />
      {cfg.label}
    </span>
  )
}

export function IntentBadge({ intent }) {
  const label = INTENT_LABELS[intent] || intent || 'غير محدد'
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
      {label}
    </span>
  )
}

export function ApprovalStatusBadge({ status }) {
  const cfg = APPROVAL_STATUS_CONFIG[status] || APPROVAL_STATUS_CONFIG.Pending
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.badgeClass}`}
    >
      {cfg.label}
    </span>
  )
}

export function SlaBadge({ slaDueAt, status }) {
  const sla = getSlaStatus(slaDueAt, status)
  const toneClasses = {
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    slate: 'bg-slate-50 text-slate-600 border-slate-200',
  }
  const Icon =
    sla.tone === 'rose'
      ? AlertTriangle
      : sla.tone === 'emerald' && (status === 'Resolved' || status === 'Closed')
        ? CheckCircle2
        : Clock

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${
        toneClasses[sla.tone] || toneClasses.slate
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{sla.label}</span>
    </span>
  )
}
