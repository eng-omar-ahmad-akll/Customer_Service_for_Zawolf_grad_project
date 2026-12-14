/**
 * Local fallback intent & priority classifier for Egyptian Arabic / Arabic / English customer messages.
 * Used when creating a ticket before the external n8n AI agent workflow enriches/triages it.
 */
export function classifyTicketMessage(messageText, orderId) {
  const text = (messageText || '').toLowerCase()

  let intent = 'Unknown'
  let priority = 'Medium'

  // Late Delivery keywords (Egyptian Arabic + MSA + English)
  if (
    /متأخر|اتأخر|تأخير|موعد|ماوصلش|موصلش|لحد دلوقتي|لسه مجاش|امتى هيوصل|late|delay|delayed/.test(
      text
    )
  ) {
    intent = 'Late Delivery'
    priority = 'High'
  }
  // Refund keywords
  else if (
    /استرداد|فلوسي|ترجيع الفلوس|عايز فلوسي|رد المبلغ|استرجاع مبلغ|كاش باك|refund|money back/.test(
      text
    )
  ) {
    intent = 'Refund'
    priority = 'High'
  }
  // Exchange keywords
  else if (
    /استبدال|تبديل|ابدل|مقاس تاني|لون تاني|بدل|تغيير المنتج|exchange|swap|replace/.test(
      text
    )
  ) {
    intent = 'Exchange'
    priority = 'Medium'
  }
  // Return keywords
  else if (
    /إرجاع|ارجاع|مرتجع|ارجع|عايز ارجع|بايظ|مكسور|تالف|عيب|غلط|return|defective|broken/.test(
      text
    )
  ) {
    intent = 'Return'
    priority = /بايظ|مكسور|تالف|broken|defective/.test(text) ? 'High' : 'Medium'
  }
  // Order Status keywords
  else if (
    /حالة الطلب|فين الطلب|وصل فين|شحن|تتبع|اوردر|الطلب|فين الاوردر|status|track|where is/.test(
      text
    )
  ) {
    intent = 'Order Status'
    priority = 'Low'
  }

  // Urgency escalation
  if (/عاجل|ضروري|فورا|نصب|مشكلة كبيرة|urgent|critical|asap/.test(text)) {
    priority = 'Critical'
  }

  const trimmedOrderId = (orderId || '').trim()
  const missingFields = trimmedOrderId ? [] : ['order_id']
  const status = trimmedOrderId ? 'New' : 'Waiting for Information'

  // Default SLA: Critical = 2h, High = 4h, Medium = 12h, Low = 24h
  const slaHoursMap = {
    Critical: 2,
    High: 4,
    Medium: 12,
    Low: 24,
  }
  const slaDueAt = new Date(
    Date.now() + (slaHoursMap[priority] || 12) * 60 * 60 * 1000
  ).toISOString()

  return {
    intent,
    priority,
    status,
    missing_fields: missingFields,
    sla_due_at: slaDueAt,
  }
}
