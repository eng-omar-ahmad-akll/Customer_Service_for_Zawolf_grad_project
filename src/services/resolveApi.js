import { supabase, isSupabaseConfigured, N8N_INTAKE_WEBHOOK } from '../lib/supabase'
import { classifyTicketMessage } from '../utils/intentClassifier'
import {
  authorizeRoleAccess,
  buildSecureWebhookRequest,
  checkRateLimit,
  detectSecurityThreats,
  sanitizeInput,
  validatePayloadLength,
} from '../security/securityGuard'
import {
  DEMO_USERS,
  DEMO_CUSTOMERS,
  DEMO_ORDERS,
  DEMO_POLICIES,
  demoState,
} from './demoStore'

function generateUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * Map raw PostgreSQL / Supabase errors into clean, user-friendly Arabic messages.
 * Never exposes internal constraint names, table names, or SQL details to the UI.
 */
export function mapDatabaseError(err) {
  const code = String(err?.code || '')
  const msg = String(err?.message || '')
  const lower = msg.toLowerCase()

  if (
    code === '23503' ||
    lower.includes('messages_ticket_id_fkey') ||
    lower.includes('tickets_order_id_fkey') ||
    lower.includes('foreign key constraint')
  ) {
    if (lower.includes('messages_ticket_id_fkey')) {
      return new Error(
        'تعذر إرسال الرسالة: التذكرة المرتبطة غير موجودة في قاعدة البيانات أو تم حذفها.'
      )
    }
    return new Error(
      'رقم الطلب غير مسجل في النظام. يرجى التأكد من الرقم الصحيح أو ترك الحقل فارغاً.'
    )
  }

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return new Error('ليس لديك صلاحية تنفيذ هذا الإجراء.')
  }

  if (code === '23505' || lower.includes('duplicate key')) {
    return new Error('هذا السجل مسجل بالفعل في النظام.')
  }

  if (
    lower.includes('violates') ||
    lower.includes('constraint') ||
    lower.includes('pgrst') ||
    lower.includes('failed to fetch') ||
    lower.includes('relation ') ||
    lower.includes('column ')
  ) {
    return new Error('تعذر إتمام العملية حالياً. يرجى المحاولة مرة أخرى.')
  }

  return err instanceof Error
    ? err
    : new Error(msg || 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى.')
}

async function safeSelect(table, orderColumn = null, ascending = false) {
  let query = supabase.from(table).select('*')
  if (orderColumn) {
    query = query.order(orderColumn, { ascending })
  }
  const { data, error } = await query
  if (error && orderColumn) {
    // Retry without ordering in case the column doesn't exist in user's deployed schema
    const retry = await supabase.from(table).select('*')
    if (retry.error) throw retry.error
    return retry.data || []
  }
  if (error) throw error
  return data || []
}

export async function fetchAllHubData() {
  if (!isSupabaseConfigured) {
    return {
      users: [...DEMO_USERS],
      customers: [...DEMO_CUSTOMERS],
      orders: [...DEMO_ORDERS],
      policies: [...DEMO_POLICIES],
      tickets: [...demoState.tickets],
      messages: [...demoState.messages],
      approval_requests: [...demoState.approval_requests],
      agent_actions: [...demoState.agent_actions],
      audit_logs: [...demoState.audit_logs],
    }
  }

  const [
    users,
    customers,
    orders,
    policies,
    tickets,
    messages,
    approval_requests,
    agent_actions,
    audit_logs,
  ] = await Promise.all([
    safeSelect('users'),
    safeSelect('customers'),
    safeSelect('orders'),
    safeSelect('policies'),
    safeSelect('tickets', 'created_at', false),
    safeSelect('messages', 'created_at', true),
    safeSelect('approval_requests', 'created_at', false),
    safeSelect('agent_actions', 'created_at', false),
    safeSelect('audit_logs', 'created_at', false),
  ])

  return {
    users,
    customers,
    orders,
    policies,
    tickets,
    messages,
    approval_requests,
    agent_actions,
    audit_logs,
  }
}

export async function triggerN8nWebhook(payload) {
  if (!N8N_INTAKE_WEBHOOK) return { skipped: true }
  try {
    const secureReq = buildSecureWebhookRequest({
      ticketId: payload.ticket_id,
      orderId: payload.order_id,
      message: payload.message,
    })
    const response = await fetch(N8N_INTAKE_WEBHOOK, {
      method: 'POST',
      headers: secureReq.headers,
      body: JSON.stringify(secureReq.body),
    })
    return { ok: response.ok, status: response.status }
  } catch (err) {
    console.warn('n8n intake webhook call failed (non-blocking):', err)
    return { ok: false, error: err.message }
  }
}

export async function createAuditLog({ actor_type, actor_id, event, before_json, after_json }) {
  const entry = {
    id: generateUuid(),
    actor_type,
    actor_id: String(actor_id || 'anonymous'),
    event,
    before_json: before_json ?? null,
    after_json: after_json ?? null,
  }

  if (!isSupabaseConfigured) {
    demoState.audit_logs.unshift({
      ...entry,
      created_at: new Date().toISOString(),
    })
    return entry
  }

  const { data, error } = await supabase.from('audit_logs').insert(entry).select().single()
  if (error) {
    console.error('Failed to insert audit_log:', error)
    return entry
  }
  return data
}

export async function submitCustomerTicket({
  customerId,
  orderId,
  messageText,
  activeRole = 'Customer',
  sessionCustomerId = null,
}) {
  // 1. OWASP A01: IDOR / Cross-Customer check
  const idorCheck = authorizeRoleAccess({
    currentRole: activeRole,
    targetCustomerId: sessionCustomerId || customerId,
    recordCustomerId: customerId,
  })
  if (!idorCheck.allowed) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: sessionCustomerId || customerId,
      event: idorCheck.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: 'OWASP_A01_IDOR',
        attempted_customer_id: customerId,
      },
    })
    throw new Error(idorCheck.reason)
  }

  // 2. OWASP A04: Rate Limiting (max 5 tickets/min/session)
  const rateCheck = checkRateLimit(customerId)
  if (!rateCheck.allowed) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: customerId,
      event: 'SECURITY_ALERT_RATE_LIMIT',
      before_json: null,
      after_json: {
        severity: 'MEDIUM',
        threat_category: 'OWASP_A04_RATE_LIMIT',
        retry_after_seconds: rateCheck.retryAfterSeconds,
      },
    })
    throw new Error(rateCheck.warningMessage)
  }

  // 3. Payload length check
  const lenCheck = validatePayloadLength(messageText, 2000)
  if (!lenCheck.valid) {
    throw new Error(lenCheck.reason)
  }

  // 4. OWASP Top 10 & LLM01: Prompt Injection / SQLi / XSS threat detection
  const msgThreat = detectSecurityThreats(messageText)
  const orderThreat = detectSecurityThreats(orderId)
  const detected = !msgThreat.safe ? msgThreat : !orderThreat.safe ? orderThreat : null
  if (detected) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: customerId,
      event: detected.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: detected.primaryCategory,
        rules: detected.threats.map((t) => t.code),
        sanitized_snippet: detected.sanitizedSnippet,
      },
    })
    throw new Error(detected.warningMessage)
  }

  // 5. OWASP A03: Input sanitization
  const sanitizedMsg = sanitizeInput(messageText)
  const sanitizedOrder = sanitizeInput(orderId || '')
  if (sanitizedMsg.wasSanitized || sanitizedOrder.wasSanitized) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: customerId,
      event: 'SECURITY_INPUT_SANITIZED',
      before_json: null,
      after_json: {
        severity: 'LOW',
        threat_category: 'OWASP_A03_SANITIZATION',
      },
    })
  }

  const cleanOrderId = sanitizedOrder.sanitized
  const cleanMessageText = sanitizedMsg.sanitized
  const classification = classifyTicketMessage(cleanMessageText, cleanOrderId)

  const newTicket = {
    id: generateUuid(),
    customer_id: customerId,
    order_id: cleanOrderId || null,
    intent: classification.intent,
    priority: classification.priority,
    status: classification.status,
    sla_due_at: classification.sla_due_at,
    missing_fields: classification.missing_fields,
  }

  const newMessage = {
    id: generateUuid(),
    ticket_id: newTicket.id,
    sender_type: 'Customer',
    content: cleanMessageText,
    policy_id: null,
    is_draft: false,
  }

  if (!isSupabaseConfigured) {
    const nowIso = new Date().toISOString()
    demoState.tickets.unshift({ ...newTicket, created_at: nowIso })
    demoState.messages.push({ ...newMessage, created_at: nowIso })
    await createAuditLog({
      actor_type: 'Customer',
      actor_id: customerId,
      event: 'TICKET_CREATED',
      before_json: null,
      after_json: {
        ticket_id: newTicket.id,
        order_id: newTicket.order_id,
        intent: newTicket.intent,
        status: newTicket.status,
        missing_fields: newTicket.missing_fields,
      },
    })
    // Non-blocking n8n trigger
    triggerN8nWebhook({
      ticket_id: newTicket.id,
      order_id: newTicket.order_id,
      message: newMessage.content,
    })
    return { ticket: newTicket, message: newMessage }
  }

  const { data: insertedTicket, error: ticketError } = await supabase
    .from('tickets')
    .insert(newTicket)
    .select()
    .single()

  if (ticketError) throw mapDatabaseError(ticketError)

  const { data: insertedMessage, error: msgError } = await supabase
    .from('messages')
    .insert({ ...newMessage, ticket_id: insertedTicket.id })
    .select()
    .single()

  if (msgError) throw mapDatabaseError(msgError)

  await createAuditLog({
    actor_type: 'Customer',
    actor_id: customerId,
    event: 'TICKET_CREATED',
    before_json: null,
    after_json: {
      ticket_id: insertedTicket.id,
      order_id: insertedTicket.order_id,
      intent: insertedTicket.intent,
      status: insertedTicket.status,
      missing_fields: insertedTicket.missing_fields,
    },
  })

  // Asynchronously trigger external n8n workflow if configured
  triggerN8nWebhook({
    ticket_id: insertedTicket.id,
    order_id: insertedTicket.order_id,
    message: insertedMessage.content,
  })

  return { ticket: insertedTicket, message: insertedMessage }
}

export async function sendSupportReply({
  ticket,
  content,
  policyId,
  agentId,
  activeRole = 'Support Agent',
}) {
  const auth = authorizeRoleAccess({
    currentRole: activeRole,
    action: 'send_support_reply',
  })
  if (!auth.allowed) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: agentId,
      event: auth.eventType,
      before_json: null,
      after_json: { severity: 'HIGH', threat_category: 'OWASP_A01_RBAC', action: 'send_support_reply' },
    })
    throw new Error(auth.reason)
  }

  const threat = detectSecurityThreats(content)
  if (!threat.safe) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: agentId,
      event: threat.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: threat.primaryCategory,
        sanitized_snippet: threat.sanitizedSnippet,
      },
    })
    throw new Error(threat.warningMessage)
  }

  const { sanitized: cleanContent } = sanitizeInput(content)
  const previousStatus = ticket.status
  // CRITICAL RULE: Sending a reply updates ticket status to 'In Progress' (never directly to 'Closed')
  const nextStatus = 'In Progress'

  const newMessage = {
    id: generateUuid(),
    ticket_id: ticket.id,
    sender_type: 'Human Support',
    content: cleanContent,
    policy_id: policyId || null,
    is_draft: false,
  }

  if (!isSupabaseConfigured) {
    demoState.messages.push({ ...newMessage, created_at: new Date().toISOString() })
    const target = demoState.tickets.find((t) => t.id === ticket.id)
    if (target) target.status = nextStatus
    await createAuditLog({
      actor_type: 'Human Support',
      actor_id: agentId,
      event: 'SUPPORT_REPLY_SENT',
      before_json: { status: previousStatus },
      after_json: { status: nextStatus, policy_id: policyId || null },
    })
    return newMessage
  }

  // Ensure ticket exists in Supabase before inserting message (prevents messages_ticket_id_fkey)
  const { data: existingTicket, error: checkErr } = await supabase
    .from('tickets')
    .select('id')
    .eq('id', ticket.id)
    .maybeSingle()

  if (checkErr) throw mapDatabaseError(checkErr)

  if (!existingTicket) {
    const { error: upsertErr } = await supabase.from('tickets').upsert({
      id: ticket.id,
      customer_id: ticket.customer_id,
      order_id: ticket.order_id || null,
      intent: ticket.intent || 'Unknown',
      priority: ticket.priority || 'Medium',
      status: ticket.status || 'New',
      sla_due_at: ticket.sla_due_at || new Date().toISOString(),
      missing_fields: ticket.missing_fields || [],
    })
    if (upsertErr) throw mapDatabaseError(upsertErr)
  }

  const { data: insertedMessage, error: msgError } = await supabase
    .from('messages')
    .insert(newMessage)
    .select()
    .single()

  if (msgError) throw mapDatabaseError(msgError)

  const { error: ticketError } = await supabase
    .from('tickets')
    .update({ status: nextStatus })
    .eq('id', ticket.id)

  if (ticketError) throw mapDatabaseError(ticketError)

  await createAuditLog({
    actor_type: 'Human Support',
    actor_id: agentId,
    event: 'SUPPORT_REPLY_SENT',
    before_json: { status: previousStatus },
    after_json: { status: nextStatus, policy_id: policyId || null },
  })

  return insertedMessage
}

export async function requestSensitiveApproval({
  ticket,
  actionType,
  reason,
  agentId,
  activeRole = 'Support Agent',
}) {
  const auth = authorizeRoleAccess({
    currentRole: activeRole,
    action: 'request_approval',
  })
  if (!auth.allowed) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: agentId,
      event: auth.eventType,
      before_json: null,
      after_json: { severity: 'HIGH', threat_category: 'OWASP_A01_RBAC', action: 'request_approval' },
    })
    throw new Error(auth.reason)
  }

  const threat = detectSecurityThreats(reason)
  if (!threat.safe) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: agentId,
      event: threat.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: threat.primaryCategory,
        sanitized_snippet: threat.sanitizedSnippet,
      },
    })
    throw new Error(threat.warningMessage)
  }

  const { sanitized: cleanReason } = sanitizeInput(reason)
  const previousStatus = ticket.status
  const approvalRecord = {
    id: generateUuid(),
    ticket_id: ticket.id,
    action_type: actionType,
    reason: cleanReason,
    status: 'Pending',
    reviewer_id: null,
    decided_at: null,
  }

  if (!isSupabaseConfigured) {
    demoState.approval_requests.unshift({
      ...approvalRecord,
      created_at: new Date().toISOString(),
    })
    const target = demoState.tickets.find((t) => t.id === ticket.id)
    if (target) target.status = 'Awaiting Approval'
    await createAuditLog({
      actor_type: 'Human Support',
      actor_id: agentId,
      event: 'APPROVAL_REQUESTED',
      before_json: { status: previousStatus },
      after_json: {
        status: 'Awaiting Approval',
        action_type: actionType,
        approval_id: approvalRecord.id,
      },
    })
    return approvalRecord
  }

  const { data: insertedApproval, error: appError } = await supabase
    .from('approval_requests')
    .insert(approvalRecord)
    .select()
    .single()

  if (appError) throw appError

  const { error: ticketError } = await supabase
    .from('tickets')
    .update({ status: 'Awaiting Approval' })
    .eq('id', ticket.id)

  if (ticketError) throw ticketError

  await createAuditLog({
    actor_type: 'Human Support',
    actor_id: agentId,
    event: 'APPROVAL_REQUESTED',
    before_json: { status: previousStatus },
    after_json: {
      status: 'Awaiting Approval',
      action_type: actionType,
      approval_id: insertedApproval.id,
    },
  })

  return insertedApproval
}

export async function decideApprovalRequest({
  approval,
  ticket,
  decision, // 'Approved' | 'Rejected'
  supervisorId,
  activeRole = 'Supervisor',
  orderAmount = null,
}) {
  const auth = authorizeRoleAccess({
    currentRole: activeRole,
    action: 'decide_approval',
    orderAmount,
  })
  if (!auth.allowed) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: supervisorId,
      event: auth.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: 'OWASP_A01_PRIVILEGE_ESCALATION',
        attempted_role: activeRole,
        approval_id: approval.id,
      },
    })
    throw new Error(auth.reason)
  }

  const actorTypeLabel = activeRole === 'Support Agent' ? 'Human Support' : 'Supervisor'
  const decidedAt = new Date().toISOString()
  const nextTicketStatus = decision === 'Approved' ? 'Resolved' : 'Escalated'
  const auditEvent =
    decision === 'Approved' ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED'

  if (!isSupabaseConfigured) {
    const targetApproval = demoState.approval_requests.find((a) => a.id === approval.id)
    if (targetApproval) {
      targetApproval.status = decision
      targetApproval.reviewer_id = supervisorId
      targetApproval.decided_at = decidedAt
    }
    if (ticket) {
      const targetTicket = demoState.tickets.find((t) => t.id === ticket.id)
      if (targetTicket) targetTicket.status = nextTicketStatus
    }
    await createAuditLog({
      actor_type: actorTypeLabel,
      actor_id: supervisorId,
      event: auditEvent,
      before_json: { approval_status: approval.status, ticket_status: ticket?.status },
      after_json: { approval_status: decision, ticket_status: nextTicketStatus },
    })
    return { decision, nextTicketStatus }
  }

  const { error: appError } = await supabase
    .from('approval_requests')
    .update({
      status: decision,
      reviewer_id: supervisorId,
      decided_at: decidedAt,
    })
    .eq('id', approval.id)

  if (appError) throw mapDatabaseError(appError)

  if (ticket) {
    const { error: ticketError } = await supabase
      .from('tickets')
      .update({ status: nextTicketStatus })
      .eq('id', ticket.id)

    if (ticketError) throw mapDatabaseError(ticketError)
  }

  await createAuditLog({
    actor_type: actorTypeLabel,
    actor_id: supervisorId,
    event: auditEvent,
    before_json: { approval_status: approval.status, ticket_status: ticket?.status },
    after_json: { approval_status: decision, ticket_status: nextTicketStatus },
  })

  return { decision, nextTicketStatus }
}

/**
 * Update an existing customer ticket's description (primary customer message) and/or order_id,
 * with security validation and mandatory audit logging.
 */
export async function updateCustomerTicket(
  ticketId,
  { description, order_id },
  actorName = 'Customer',
  options = {}
) {
  const lenCheck = validatePayloadLength(description, 2000)
  if (!lenCheck.valid) {
    throw new Error(lenCheck.reason)
  }

  const descThreat = detectSecurityThreats(description)
  const orderThreat = detectSecurityThreats(order_id || '')
  const detected = !descThreat.safe ? descThreat : !orderThreat.safe ? orderThreat : null
  if (detected) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: actorName,
      event: detected.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: detected.primaryCategory,
        sanitized_snippet: detected.sanitizedSnippet,
      },
    })
    throw new Error(detected.warningMessage)
  }

  const cleanDesc = sanitizeInput(description).sanitized
  const cleanOrderId = sanitizeInput(order_id || '').sanitized || null
  const missingFields = cleanOrderId ? [] : ['order_id']
  const nextStatus = cleanOrderId
    ? options.previousStatus === 'Waiting for Information'
      ? 'New'
      : options.previousStatus || 'New'
    : 'Waiting for Information'

  if (!isSupabaseConfigured) {
    const targetTicket = demoState.tickets.find((t) => t.id === ticketId)
    if (targetTicket) {
      targetTicket.order_id = cleanOrderId
      targetTicket.description = cleanDesc
      targetTicket.missing_fields = missingFields
      targetTicket.status = nextStatus
    }
    const targetMsg = demoState.messages.find(
      (m) => m.ticket_id === ticketId && m.sender_type === 'Customer'
    )
    if (targetMsg) {
      targetMsg.content = cleanDesc
    } else {
      demoState.messages.push({
        id: generateUuid(),
        ticket_id: ticketId,
        sender_type: 'Customer',
        content: cleanDesc,
        policy_id: null,
        is_draft: false,
        created_at: new Date().toISOString(),
      })
    }
    await createAuditLog({
      actor_type: 'Customer',
      actor_id: actorName,
      event: 'TICKET_UPDATED_BY_CUSTOMER',
      before_json: {
        order_id: options.previousOrderId ?? null,
        description: (options.previousDescription || '').slice(0, 120),
      },
      after_json: {
        ticket_id: ticketId,
        order_id: cleanOrderId,
        description: cleanDesc.slice(0, 120),
        actor_role: 'Customer',
        actor_name: actorName,
      },
    })
    return { ticketId, order_id: cleanOrderId, description: cleanDesc }
  }

  const { error: ticketError } = await supabase
    .from('tickets')
    .update({
      order_id: cleanOrderId,
      missing_fields: missingFields,
      status: nextStatus,
    })
    .eq('id', ticketId)

  if (ticketError) throw mapDatabaseError(ticketError)

  // Best-effort sync of tickets.description if that column exists in deployed schema
  await supabase
    .from('tickets')
    .update({ description: cleanDesc })
    .eq('id', ticketId)

  const { data: existingMsgs } = await supabase
    .from('messages')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true })
    .limit(10)

  const targetMsg =
    (existingMsgs || []).find(
      (m) => (m.sender_type || '').toLowerCase() === 'customer'
    ) ||
    (existingMsgs || [])[0] ||
    null

  if (targetMsg) {
    const msgUpdate = {}
    if ('content' in targetMsg) msgUpdate.content = cleanDesc
    if ('text' in targetMsg) msgUpdate.text = cleanDesc
    if ('message' in targetMsg) msgUpdate.message = cleanDesc
    if (Object.keys(msgUpdate).length === 0) msgUpdate.content = cleanDesc

    const { error: msgError } = await supabase
      .from('messages')
      .update(msgUpdate)
      .eq('id', targetMsg.id)
    if (msgError) throw mapDatabaseError(msgError)
  } else {
    const { error: insertMsgErr } = await supabase.from('messages').insert({
      id: generateUuid(),
      ticket_id: ticketId,
      sender_type: 'Customer',
      content: cleanDesc,
      policy_id: null,
      is_draft: false,
    })
    if (insertMsgErr) throw mapDatabaseError(insertMsgErr)
  }

  const { data: refreshedMsgs } = await supabase
    .from('messages')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true })

  await createAuditLog({
    actor_type: 'Customer',
    actor_id: actorName,
    event: 'TICKET_UPDATED_BY_CUSTOMER',
    before_json: {
      order_id: options.previousOrderId ?? null,
      description: (options.previousDescription || '').slice(0, 120),
    },
    after_json: {
      ticket_id: ticketId,
      order_id: cleanOrderId,
      description: cleanDesc.slice(0, 120),
      actor_role: 'Customer',
      actor_name: actorName,
    },
  })

  return {
    ticketId,
    order_id: cleanOrderId,
    description: cleanDesc,
    messages: refreshedMsgs || [],
  }
}

/**
 * Permanently record an immutable audit log entry BEFORE deleting a customer ticket.
 */
export async function deleteCustomerTicket(
  ticketId,
  ticketSnapshot = {},
  actorName = 'Customer'
) {
  // 1. Write permanent audit log BEFORE deletion so the trail is preserved
  await createAuditLog({
    actor_type: 'Customer',
    actor_id: actorName,
    event: 'TICKET_DELETED_BY_CUSTOMER',
    before_json: {
      ticket_id: ticketId,
      order_id: ticketSnapshot?.order_id || null,
      status: ticketSnapshot?.status || null,
      description_snippet: (ticketSnapshot?.description || '').slice(0, 120),
    },
    after_json: {
      deleted: true,
      actor_role: 'Customer',
      actor_name: actorName,
    },
  })

  if (!isSupabaseConfigured) {
    demoState.tickets = demoState.tickets.filter((t) => t.id !== ticketId)
    demoState.messages = demoState.messages.filter((m) => m.ticket_id !== ticketId)
    demoState.approval_requests = demoState.approval_requests.filter(
      (a) => a.ticket_id !== ticketId
    )
    return { deleted: true, ticketId }
  }

  // Delete child messages first in case FK does not cascade
  await supabase.from('messages').delete().eq('ticket_id', ticketId)

  const { error: deleteError } = await supabase
    .from('tickets')
    .delete()
    .eq('id', ticketId)

  if (deleteError) throw mapDatabaseError(deleteError)

  return { deleted: true, ticketId }
}

// ---------------------------------------------------------------------------
// OTP, 2FA, Password Reset & Security Settings
// ---------------------------------------------------------------------------

const demoOtpStore = []
const demoUserSecurityMap = new Map()

export async function requestOtpCode({
  userId = null,
  email = '',
  purpose = 'two_factor',
  channel = 'email',
  telegramChatId = '',
  telegramUsername = '',
}) {
  const code = String(Math.floor(100000 + Math.random() * 900000))
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

  const record = {
    id: generateUuid(),
    user_id: userId || null,
    email: (email || '').trim().toLowerCase(),
    code,
    purpose,
    channel,
    expires_at: expiresAt,
    used: false,
  }

  demoOtpStore.unshift(record)

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('otp_codes').insert(record)
    } catch {
      // Fallback to in-memory store if otp_codes table is not yet provisioned
    }
  }

  let simulated = true
  let otpToken = ''
  try {
    const res = await fetch('/api/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: record.email,
        code,
        purpose,
        channel,
        telegramChatId,
        telegramUsername,
      }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(json?.error || 'تعذر إرسال رمز التحقق.')
    }
    simulated = Boolean(json?.simulated)
    otpToken = json?.otpToken || ''
  } catch (err) {
    if (err instanceof Error && err.message && !err.message.includes('fetch')) {
      throw err
    }
    simulated = true
  }

  return { ok: true, simulated, code: simulated ? code : null, channel, otpToken }
}

export async function verifyOtpCode({
  userId = null,
  email = '',
  code,
  purpose = 'two_factor',
  otpToken = '',
}) {
  const cleanCode = String(code || '').trim()
  const cleanEmail = (email || '').trim().toLowerCase()
  const nowIso = new Date().toISOString()

  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('يرجى إدخال رمز تحقق مكون من 6 أرقام.')
  }

  // 1. Prefer server-side HMAC otpToken verification when otpToken is present
  if (otpToken) {
    try {
      const res = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          code: cleanCode,
          purpose,
          otpToken,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json?.ok) {
        return { valid: true }
      }
      if (res.status === 400) {
        throw new Error(json?.error || 'رمز التحقق غير صحيح أو منتهي الصلاحية.')
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('fetch')) {
        throw err
      }
      // Fall through to DB / demoOtpStore if offline dev
    }
  }

  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from('otp_codes')
        .select('*')
        .eq('code', cleanCode)
        .eq('purpose', purpose)
        .eq('used', false)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)

      if (userId) query = query.eq('user_id', userId)
      else if (cleanEmail) query = query.eq('email', cleanEmail)

      const { data } = await query
      if (data && data.length > 0) {
        await supabase
          .from('otp_codes')
          .update({ used: true })
          .eq('id', data[0].id)
        return { valid: true }
      }
    } catch {
      // Fall through to demoOtpStore check
    }
  }

  const localMatch = demoOtpStore.find(
    (item) =>
      !item.used &&
      item.code === cleanCode &&
      item.purpose === purpose &&
      item.expires_at > nowIso &&
      ((userId && item.user_id === userId) ||
        (cleanEmail && item.email === cleanEmail) ||
        (!userId && !cleanEmail))
  )

  if (!localMatch) {
    throw new Error('رمز التحقق غير صحيح أو منتهي الصلاحية.')
  }

  localMatch.used = true
  return { valid: true }
}

export async function getUserSecuritySettings(userId) {
  const defaults = {
    two_factor_enabled: false,
    two_factor_channel: 'email',
    telegram_chat_id: '',
    telegram_username: '',
    telegram_verified: false,
  }
  if (!userId) return defaults

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase
        .from('users')
        .select(
          'two_factor_enabled, two_factor_channel, telegram_chat_id, telegram_username, telegram_verified'
        )
        .eq('id', userId)
        .maybeSingle()
      if (data) {
        return {
          two_factor_enabled: Boolean(data.two_factor_enabled),
          two_factor_channel:
            data.two_factor_channel === 'telegram' ? 'telegram' : 'email',
          telegram_chat_id: data.telegram_chat_id || '',
          telegram_username: data.telegram_username || '',
          telegram_verified: Boolean(data.telegram_verified),
        }
      }
    } catch {
      // Fallback
    }
  }

  return demoUserSecurityMap.get(userId) || defaults
}

export async function updateUserSecuritySettings(userId, settings) {
  const existing = await getUserSecuritySettings(userId)
  const payload = {
    two_factor_enabled: Boolean(settings.two_factor_enabled),
    two_factor_channel:
      settings.two_factor_channel === 'telegram' ? 'telegram' : 'email',
    telegram_chat_id:
      settings.telegram_chat_id !== undefined
        ? String(settings.telegram_chat_id || '').trim()
        : existing.telegram_chat_id,
    telegram_username:
      settings.telegram_username !== undefined
        ? String(settings.telegram_username || '')
            .trim()
            .replace(/^@+/, '')
            .toLowerCase()
        : existing.telegram_username,
    telegram_verified:
      settings.telegram_verified !== undefined
        ? Boolean(settings.telegram_verified)
        : existing.telegram_verified,
  }

  demoUserSecurityMap.set(userId, payload)

  if (isSupabaseConfigured && supabase && userId) {
    try {
      const upsertRow = { id: userId, ...payload }
      if (settings.email) upsertRow.email = settings.email
      if (settings.name) upsertRow.name = settings.name
      if (settings.role) upsertRow.role = settings.role
      await supabase.from('users').upsert(upsertRow, { onConflict: 'id' })
    } catch {
      // Best-effort sync
    }
  }

  return payload
}

export async function requestTelegramLinkOtp({
  userId,
  email,
  telegramUsername,
}) {
  const cleanUsername = String(telegramUsername || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
  if (!cleanUsername) {
    throw new Error('يرجى إدخال اسم مستخدم تليجرام (@username).')
  }

  try {
    const res = await fetch('/api/telegram-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'send',
        userId,
        email,
        telegramUsername: cleanUsername,
      }),
    })
    const json = await res.json().catch(() => ({}))

    if (!res.ok) {
      throw new Error(json?.error || 'تعذر إرسال كود توثيق تليجرام.')
    }

    if (json.simulated && json.code) {
      demoOtpStore.unshift({
        id: generateUuid(),
        user_id: userId || null,
        email: (email || '').trim().toLowerCase(),
        code: json.code,
        purpose: 'telegram_link',
        channel: 'telegram',
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        used: false,
      })
    }

    return {
      ok: Boolean(json.ok),
      needsStart: Boolean(json.needsStart),
      simulated: Boolean(json.simulated),
      chatId: json.chatId || '',
      botUsername: json.botUsername || 'omars_team_waselna_resolve_otp_bot',
      code: json.simulated ? json.code : null,
      otpToken: json.otpToken || '',
      message: json.message || '',
    }
  } catch (err) {
    if (err instanceof TypeError || err.message?.includes('fetch')) {
      const code = String(Math.floor(100000 + Math.random() * 900000))
      demoOtpStore.unshift({
        id: generateUuid(),
        user_id: userId || null,
        email: (email || '').trim().toLowerCase(),
        code,
        purpose: 'telegram_link',
        channel: 'telegram',
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        used: false,
      })
      return {
        ok: true,
        needsStart: false,
        simulated: true,
        chatId: `sim-${cleanUsername}`,
        botUsername: 'omars_team_waselna_resolve_otp_bot',
        code,
        message: '',
      }
    }
    throw err
  }
}

export async function confirmTelegramLinkVerification({
  userId,
  email,
  code,
  telegramUsername,
  chatId,
  otpToken = '',
  actorName = '',
  actorRole = 'Customer',
}) {
  const cleanUsername = String(telegramUsername || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()

  let verifiedData = null
  try {
    const res = await fetch('/api/telegram-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify',
        userId,
        email,
        role: actorRole,
        name: actorName,
        code: String(code || '').trim(),
        telegramUsername: cleanUsername,
        chatId,
        otpToken,
      }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(json?.error || 'رمز التحقق غير صحيح أو منتهي الصلاحية.')
    }
    verifiedData = json
  } catch (err) {
    // Only fall back to local demoOtpStore when /api/telegram-link is unreachable (offline dev)
    if (err instanceof TypeError || err.message?.includes('fetch')) {
      await verifyOtpCode({
        userId,
        email,
        code,
        purpose: 'telegram_link',
      })
    } else {
      throw err
    }
  }

  const updated = await updateUserSecuritySettings(userId, {
    email,
    name: actorName,
    role: actorRole,
    telegram_username: verifiedData?.telegram_username || cleanUsername,
    telegram_chat_id: verifiedData?.telegram_chat_id || chatId,
    telegram_verified: true,
  })

  await createAuditLog({
    actor_type: actorRole,
    actor_id: userId || email,
    event: 'TELEGRAM_VERIFIED',
    before_json: null,
    after_json: {
      telegram_username: updated.telegram_username,
      telegram_chat_id: updated.telegram_chat_id,
      telegram_verified: true,
      actor_name: actorName || email,
    },
  })

  return updated
}

// ---------------------------------------------------------------------------
// Customer Direct Escalation (Report Ticket to Supervisor)
// ---------------------------------------------------------------------------

export async function reportCustomerTicket(
  ticketId,
  reportReason,
  actorName = 'Customer',
  ticketSnapshot = {}
) {
  const lenCheck = validatePayloadLength(reportReason, 1000)
  if (!lenCheck.valid) {
    throw new Error(lenCheck.reason)
  }

  const threat = detectSecurityThreats(reportReason)
  if (!threat.safe) {
    await createAuditLog({
      actor_type: 'System',
      actor_id: actorName,
      event: threat.eventType,
      before_json: null,
      after_json: {
        severity: 'HIGH',
        threat_category: threat.primaryCategory,
        sanitized_snippet: threat.sanitizedSnippet,
      },
    })
    throw new Error(threat.warningMessage)
  }

  const cleanReason = sanitizeInput(reportReason).sanitized
  const reportedAt = new Date().toISOString()

  if (!isSupabaseConfigured) {
    const target = demoState.tickets.find((t) => t.id === ticketId)
    if (target) {
      target.is_reported = true
      target.report_reason = cleanReason
      target.reported_at = reportedAt
      target.status = 'Escalated'
    }
    await createAuditLog({
      actor_type: 'Customer',
      actor_id: actorName,
      event: 'TICKET_REPORTED_TO_SUPERVISOR',
      before_json: { status: ticketSnapshot?.status || null },
      after_json: {
        ticket_id: ticketId,
        order_id: ticketSnapshot?.order_id || null,
        is_reported: true,
        report_reason: cleanReason,
        reported_at: reportedAt,
        status: 'Escalated',
        actor_name: actorName,
      },
    })
    return { ticketId, status: 'Escalated', report_reason: cleanReason }
  }

  const { error: statusErr } = await supabase
    .from('tickets')
    .update({ status: 'Escalated' })
    .eq('id', ticketId)

  if (statusErr) throw mapDatabaseError(statusErr)

  // Best-effort update of escalation columns if present in schema
  await supabase
    .from('tickets')
    .update({
      is_reported: true,
      report_reason: cleanReason,
      reported_at: reportedAt,
    })
    .eq('id', ticketId)

  await createAuditLog({
    actor_type: 'Customer',
    actor_id: actorName,
    event: 'TICKET_REPORTED_TO_SUPERVISOR',
    before_json: { status: ticketSnapshot?.status || null },
    after_json: {
      ticket_id: ticketId,
      order_id: ticketSnapshot?.order_id || null,
      is_reported: true,
      report_reason: cleanReason,
      reported_at: reportedAt,
      status: 'Escalated',
      actor_name: actorName,
    },
  })

  return { ticketId, status: 'Escalated', report_reason: cleanReason }
}

export async function resolveReportedTicketBySupervisor({
  ticket,
  decision, // 'Resolved' | 'Closed'
  note = '',
  supervisorId,
}) {
  const previousStatus = ticket.status
  const cleanNote = sanitizeInput(note).sanitized

  if (!isSupabaseConfigured) {
    const target = demoState.tickets.find((t) => t.id === ticket.id)
    if (target) {
      target.status = decision
      target.is_reported = false
    }
    await createAuditLog({
      actor_type: 'Supervisor',
      actor_id: supervisorId,
      event: 'SUPERVISOR_ESCALATION_OVERRIDE',
      before_json: { status: previousStatus, report_reason: ticket.report_reason || null },
      after_json: {
        ticket_id: ticket.id,
        status: decision,
        override_note: cleanNote || null,
      },
    })
    return { status: decision }
  }

  const { error: ticketErr } = await supabase
    .from('tickets')
    .update({ status: decision })
    .eq('id', ticket.id)

  if (ticketErr) throw mapDatabaseError(ticketErr)

  await supabase
    .from('tickets')
    .update({ is_reported: false })
    .eq('id', ticket.id)

  await createAuditLog({
    actor_type: 'Supervisor',
    actor_id: supervisorId,
    event: 'SUPERVISOR_ESCALATION_OVERRIDE',
    before_json: { status: previousStatus, report_reason: ticket.report_reason || null },
    after_json: {
      ticket_id: ticket.id,
      status: decision,
      override_note: cleanNote || null,
    },
  })

  return { status: decision }
}
