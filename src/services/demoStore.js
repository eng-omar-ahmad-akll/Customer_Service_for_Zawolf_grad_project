// Realistic Egyptian e-commerce seed data used ONLY when Supabase env vars are not yet configured.

const now = Date.now()
const hoursFromNow = (h) => new Date(now + h * 3600 * 1000).toISOString()
const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString()

export const DEMO_USERS = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'أحمد محمود (عميل)',
    role: 'Customer',
    email: 'ahmed.customer@example.com',
    active: true,
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'سارة خالد (أخصائي دعم)',
    role: 'Support Agent',
    email: 'sara.agent@waselna.eg',
    active: true,
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    name: 'كريم طارق (مشرف الجودة)',
    role: 'Supervisor',
    email: 'karim.supervisor@waselna.eg',
    active: true,
  },
]

export const DEMO_CUSTOMERS = [
  {
    id: 'c1111111-1111-1111-1111-111111111111',
    user_id: '11111111-1111-1111-1111-111111111111',
    display_name: 'أحمد محمود',
    phone_masked: '010****4821',
    email_masked: 'ah***@gmail.com',
    consent_status: true,
  },
  {
    id: 'c2222222-2222-2222-2222-222222222222',
    user_id: null,
    display_name: 'مريم عادل',
    phone_masked: '011****9034',
    email_masked: 'ma***@yahoo.com',
    consent_status: true,
  },
]

export const DEMO_ORDERS = [
  {
    id: 'WR-1042',
    customer_id: 'c1111111-1111-1111-1111-111111111111',
    product: 'سماعة بلوتوث لاسلكية Pro ANC - أسود',
    amount: 1850,
    order_status: 'Shipped',
    expected_date: new Date(now - 24 * 3600 * 1000).toISOString().slice(0, 10),
    tracking_status: 'عالق في مركز فرز القاهرة الجديدة - بانتظار المندوب',
  },
  {
    id: 'WR-1089',
    customer_id: 'c2222222-2222-2222-2222-222222222222',
    product: 'ماكينة قهوة إسبريسو منزلية 15 بار',
    amount: 4200,
    order_status: 'Delivered',
    expected_date: new Date(now - 72 * 3600 * 1000).toISOString().slice(0, 10),
    tracking_status: 'تم التسليم - الإسكندرية (سموحة)',
  },
  {
    id: 'WR-1105',
    customer_id: 'c1111111-1111-1111-1111-111111111111',
    product: 'ساعة ذكية رياضية مقاومة للماء',
    amount: 2490,
    order_status: 'Processing',
    expected_date: new Date(now + 48 * 3600 * 1000).toISOString().slice(0, 10),
    tracking_status: 'جاري التجهيز والتغليف في المخزن',
  },
]

export const DEMO_POLICIES = [
  {
    id: 'POL-LATE-01',
    title: 'سياسة التعويض عن تأخير الشحن',
    topic: 'Late Delivery',
    content:
      'في حال تأخر الشحنة عن الموعد المتوقع بأكثر من 48 ساعة عمل، يحق للعميل الحصول على متابعة فورية مع شركة الشحن وإعفاء من مصاريف الشحن أو قسيمة تعويض بقيمة 50 ج.م.',
    source_url: 'https://waselna.eg/policies/late-delivery',
    version: 'v2.1',
  },
  {
    id: 'POL-REFUND-02',
    title: 'سياسة الاسترداد المالي والمرتجعات',
    topic: 'Refund',
    content:
      'يتم استرداد المبلغ كاملاً خلال 5 إلى 7 أيام عمل على نفس وسيلة الدفع أو المحفظة الإلكترونية بعد فحص المنتج المرتجع أو تأكيد الإلغاء، ويشترط موافقة المشرف للمبالغ التي تتجاوز 1000 ج.م.',
    source_url: 'https://waselna.eg/policies/refunds',
    version: 'v3.0',
  },
  {
    id: 'POL-EXCH-03',
    title: 'سياسة الاستبدال خلال 14 يوماً',
    topic: 'Exchange',
    content:
      'يمكن استبدال المنتج خلال 14 يوماً من تاريخ الاستلام بشرط وجوده في حالته الأصلية وبالعبوة الكاملة دون استخدام.',
    source_url: 'https://waselna.eg/policies/exchange',
    version: 'v1.4',
  },
  {
    id: 'POL-STAT-04',
    title: 'سياسة تتبع وتحديث حالة الطلب',
    topic: 'Order Status',
    content:
      'يتم تحديث حالة الشحنة لحظياً عبر رقم التتبع، وفي حال عدم تحديث الحالة لأكثر من 24 ساعة يتم فتح تذكرة متابعة مع شركة الشحن.',
    source_url: 'https://waselna.eg/policies/tracking',
    version: 'v1.2',
  },
]

export const demoState = {
  tickets: [
    {
      id: 't1111111-1111-1111-1111-111111111111',
      customer_id: 'c1111111-1111-1111-1111-111111111111',
      order_id: 'WR-1042',
      intent: 'Late Delivery',
      priority: 'High',
      status: 'In Progress',
      sla_due_at: hoursFromNow(1.5),
      missing_fields: [],
      created_at: hoursAgo(3),
    },
    {
      id: 't2222222-2222-2222-2222-222222222222',
      customer_id: 'c2222222-2222-2222-2222-222222222222',
      order_id: 'WR-1089',
      intent: 'Refund',
      priority: 'Critical',
      status: 'Awaiting Approval',
      sla_due_at: hoursFromNow(0.8),
      missing_fields: [],
      created_at: hoursAgo(5),
    },
    {
      id: 't3333333-3333-3333-3333-333333333333',
      customer_id: 'c1111111-1111-1111-1111-111111111111',
      order_id: '',
      intent: 'Order Status',
      priority: 'Medium',
      status: 'Waiting for Information',
      sla_due_at: hoursFromNow(9),
      missing_fields: ['order_id'],
      created_at: hoursAgo(1),
    },
  ],
  messages: [
    {
      id: 'm1',
      ticket_id: 't1111111-1111-1111-1111-111111111111',
      sender_type: 'Customer',
      content: 'السلام عليكم، الاوردر WR-1042 متأخر بقاله يومين ومحدش كلمني من الشحن.',
      policy_id: null,
      is_draft: false,
      created_at: hoursAgo(3),
    },
    {
      id: 'm2',
      ticket_id: 't1111111-1111-1111-1111-111111111111',
      sender_type: 'Agent',
      content:
        'أهلاً بحضرتك يا فندم، تم التحقق من شحنة WR-1042 وهي حالياً في مركز فرز القاهرة الجديدة، وتم توجيه طلب استعجال للمندوب وفقاً لسياسة التأخير.',
      policy_id: 'POL-LATE-01',
      is_draft: false,
      created_at: hoursAgo(2.5),
    },
    {
      id: 'm3',
      ticket_id: 't2222222-2222-2222-2222-222222222222',
      sender_type: 'Customer',
      content: 'ماكينة القهوة وصلت بتسرب مياه وعايزة استرداد المبلغ كامل فوراً.',
      policy_id: null,
      is_draft: false,
      created_at: hoursAgo(5),
    },
    {
      id: 'm4',
      ticket_id: 't3333333-3333-3333-3333-333333333333',
      sender_type: 'Customer',
      content: 'لو سمحت عايز اعرف الساعة الذكية هتوصل امتى؟',
      policy_id: null,
      is_draft: false,
      created_at: hoursAgo(1),
    },
  ],
  approval_requests: [
    {
      id: 'ar1',
      ticket_id: 't2222222-2222-2222-2222-222222222222',
      action_type: 'Refund',
      reason: 'المنتج به عيب صناعة (تسريب مياه) والمبلغ يتجاوز الحد التلقائي (4,200 ج.م).',
      status: 'Pending',
      reviewer_id: null,
      decided_at: null,
      created_at: hoursAgo(4),
    },
  ],
  agent_actions: [
    {
      id: 'aa1',
      ticket_id: 't1111111-1111-1111-1111-111111111111',
      agent_name: 'TriageAgent-AR',
      tool_name: 'lookup_order_tracking',
      input_hash: 'sha256:9f82a1c4',
      idempotency_key: 'idem-wr1042-001',
      result_status: 'SUCCESS',
      created_at: hoursAgo(2.9),
    },
    {
      id: 'aa2',
      ticket_id: 't2222222-2222-2222-2222-222222222222',
      agent_name: 'PolicyGuardAgent',
      tool_name: 'create_refund_approval_gate',
      input_hash: 'sha256:4b12e9d0',
      idempotency_key: 'idem-wr1089-002',
      result_status: 'PENDING_HUMAN_APPROVAL',
      created_at: hoursAgo(4),
    },
  ],
  audit_logs: [
    {
      id: 'al1',
      actor_type: 'Customer',
      actor_id: 'c1111111-1111-1111-1111-111111111111',
      event: 'TICKET_CREATED',
      before_json: null,
      after_json: { order_id: 'WR-1042', intent: 'Late Delivery', status: 'New' },
      created_at: hoursAgo(3),
    },
    {
      id: 'al2',
      actor_type: 'Human Support',
      actor_id: '22222222-2222-2222-2222-222222222222',
      event: 'APPROVAL_REQUESTED',
      before_json: { status: 'In Progress' },
      after_json: { status: 'Awaiting Approval', action_type: 'Refund' },
      created_at: hoursAgo(4),
    },
  ],
}
