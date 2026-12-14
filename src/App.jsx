import { useState, useEffect, useCallback, useMemo } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { fetchAllHubData, createAuditLog } from './services/resolveApi'
import { authorizeRoleAccess } from './security/securityGuard'
import { TopBar } from './components/TopBar'
import { AuthModal } from './components/AuthModal'
import { ProfileSecurityModal } from './components/ProfileSecurityModal'
import { CustomerPortal } from './components/CustomerPortal'
import { SupportAgentView } from './components/SupportAgentView'
import { SupervisorView } from './components/SupervisorView'
import { SocSecurityPanel } from './components/SocSecurityPanel'

export function App() {
  const [activeRole, setActiveRole] = useState('Customer')
  const [authUser, setAuthUser] = useState(null)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [authPromptMessage, setAuthPromptMessage] = useState('')
  const [isProfileSecurityOpen, setIsProfileSecurityOpen] = useState(false)

  const [hubData, setHubData] = useState({
    users: [],
    customers: [],
    orders: [],
    policies: [],
    tickets: [],
    messages: [],
    approval_requests: [],
    agent_actions: [],
    audit_logs: [],
  })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true)
    else setLoading(true)
    setErrorMsg('')

    try {
      const data = await fetchAllHubData()
      setHubData(data)
    } catch (err) {
      setErrorMsg(
        err.message || 'تعذر تحميل البيانات من Supabase. تأكد من صلاحيات الجداول (RLS).'
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData(false)
  }, [loadData])

  // Sync Supabase Auth session & role metadata if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return

    async function syncUserRole(user) {
      if (!user) {
        setAuthUser(null)
        return
      }
      if (user.user_metadata?.role) {
        setAuthUser(user)
        setActiveRole(user.user_metadata.role)
        return
      }
      try {
        const { data: profile } = await supabase
          .from('users')
          .select('role, name')
          .eq('id', user.id)
          .single()
        const resolvedRole = profile?.role || 'Customer'
        const enrichedUser = {
          ...user,
          user_metadata: {
            ...user.user_metadata,
            role: resolvedRole,
            name: profile?.name || user.user_metadata?.name || user.email,
          },
        }
        setAuthUser(enrichedUser)
        setActiveRole(resolvedRole)
      } catch {
        setAuthUser(user)
      }
    }

    supabase.auth.getSession().then(({ data }) => {
      syncUserRole(data?.session?.user || null)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      syncUserRole(session?.user || null)
    })

    return () => {
      listener?.subscription?.unsubscribe()
    }
  }, [])

  // Optional Supabase Realtime subscription for live updates across roles
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return

    const channel = supabase
      .channel('waselna-resolve-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tickets' },
        () => loadData(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => loadData(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'approval_requests' },
        () => loadData(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_logs' },
        () => loadData(true)
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [loadData])

  const activeCustomerId = useMemo(() => {
    if (authUser) {
      const matched = hubData.customers.find((c) => c.user_id === authUser.id)
      if (matched) return matched.id
    }
    return hubData.customers[0]?.id || 'c1111111-1111-1111-1111-111111111111'
  }, [authUser, hubData.customers])

  const activeAgentId = useMemo(() => {
    if (authUser) return authUser.id
    const agent = hubData.users.find((u) => u.role === 'Support Agent')
    return agent?.id || '22222222-2222-2222-2222-222222222222'
  }, [authUser, hubData.users])

  const activeSupervisorId = useMemo(() => {
    if (authUser) return authUser.id
    const sup = hubData.users.find((u) => u.role === 'Supervisor')
    return sup?.id || '33333333-3333-3333-3333-333333333333'
  }, [authUser, hubData.users])

  async function handleSignOut() {
    if (supabase) {
      await supabase.auth.signOut()
    }
    setAuthUser(null)
  }

  async function handleSelectRole(targetRole) {
    const authenticatedRole = authUser?.user_metadata?.role
    if (authenticatedRole && targetRole !== authenticatedRole) {
      const auth = authorizeRoleAccess({
        currentRole: authenticatedRole,
        targetView: targetRole,
      })
      if (!auth.allowed) {
        await createAuditLog({
          actor_type: 'System',
          actor_id: authUser.id || activeCustomerId,
          event: auth.eventType,
          before_json: null,
          after_json: {
            severity: 'HIGH',
            threat_category: 'OWASP_A01_UNAUTHORIZED_VIEW',
            current_role: authenticatedRole,
            attempted_view: targetRole,
          },
        })
        setErrorMsg(auth.reason)
        await loadData(true)
        return
      }
    }
    setErrorMsg('')
    setActiveRole(targetRole)
  }

  function requireAuthForAction() {
    if (authUser) return true
    setAuthPromptMessage(
      'وضع التصفح للزوار فقط: يرجى تسجيل الدخول أو إنشاء حساب لتنفيذ هذا الإجراء.'
    )
    setIsAuthModalOpen(true)
    return false
  }

  const effectiveRole = authUser?.user_metadata?.role || activeRole

  return (
    <div className="min-h-screen flex flex-col bg-slate-50" dir="rtl">
      <TopBar
        activeRole={effectiveRole}
        onSelectRole={handleSelectRole}
        authUser={authUser}
        onOpenAuth={() => {
          setAuthPromptMessage('')
          setIsAuthModalOpen(true)
        }}
        onOpenProfileSecurity={() => setIsProfileSecurityOpen(true)}
        onSignOut={handleSignOut}
        onRefresh={() => loadData(true)}
        refreshing={refreshing}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {errorMsg && (
          <div className="mb-5 flex items-start gap-2.5 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold">تنبيه أمني / النظام:</strong>
              <span>{errorMsg}</span>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <p className="text-sm font-semibold">جاري تحميل مركز حلول العملاء...</p>
          </div>
        ) : effectiveRole === 'Customer' ? (
          <CustomerPortal
            customerId={activeCustomerId}
            actorName={authUser?.user_metadata?.name || authUser?.email || 'عميل'}
            tickets={hubData.tickets}
            messages={hubData.messages}
            onDataChanged={() => loadData(true)}
            requireAuthForAction={requireAuthForAction}
          />
        ) : effectiveRole === 'Support Agent' ? (
          <SupportAgentView
            agentId={activeAgentId}
            tickets={hubData.tickets}
            orders={hubData.orders}
            customers={hubData.customers}
            policies={hubData.policies}
            messages={hubData.messages}
            approvalRequests={hubData.approval_requests}
            onDataChanged={() => loadData(true)}
            requireAuthForAction={requireAuthForAction}
          />
        ) : effectiveRole === 'Supervisor' ? (
          <SupervisorView
            supervisorId={activeSupervisorId}
            tickets={hubData.tickets}
            orders={hubData.orders}
            approvalRequests={hubData.approval_requests}
            agentActions={hubData.agent_actions}
            auditLogs={hubData.audit_logs}
            onDataChanged={() => loadData(true)}
            requireAuthForAction={requireAuthForAction}
          />
        ) : (
          <SocSecurityPanel
            auditLogs={hubData.audit_logs}
            requireAuthForAction={requireAuthForAction}
          />
        )}
      </main>

      <AuthModal
        isOpen={isAuthModalOpen}
        initialNotice={authPromptMessage}
        onClose={() => {
          setIsAuthModalOpen(false)
          setAuthPromptMessage('')
        }}
        onAuthSuccess={(user, resolvedRole) => {
          setErrorMsg('')
          setAuthPromptMessage('')
          setAuthUser(user)
          const nextRole = resolvedRole || user?.user_metadata?.role
          if (nextRole) {
            setActiveRole(nextRole)
          }
          loadData(true)
        }}
      />

      <ProfileSecurityModal
        isOpen={isProfileSecurityOpen}
        onClose={() => setIsProfileSecurityOpen(false)}
        authUser={authUser}
        activeRole={effectiveRole}
        onEmailUpdated={async (newEmail) => {
          setAuthUser((prev) => (prev ? { ...prev, email: newEmail } : prev))
          if (isSupabaseConfigured && supabase) {
            try {
              await supabase.auth.refreshSession()
            } catch {
              // Session already updated in UI state
            }
          }
          await loadData(true)
        }}
      />
    </div>
  )
}

export default App
