# Waselna Resolve (وصلنا ريزولف)

> **Engineered & Architected by Eng. Omar Akl (عمر عقل)**
>
> An enterprise-grade **Agentic Customer Resolution & Security Governance Hub** built for Egyptian & Arabic e-commerce operations — featuring strict 4-role RBAC isolation, Guest Read-Only preview mode, Dual-Channel OTP (Gmail SMTP & Verified Telegram Bot Handshake), Digital QR Identity Cards, Human-in-the-Loop (HITL) financial approvals, and a live SOC & OWASP Top 10 Self-Test Center.

[![Live Deployment](https://img.shields.io/badge/Live%20Demo-waselna--resolve.vercel.app-10b981?style=for-the-badge&logo=vercel&logoColor=white)](https://waselna-resolve.vercel.app/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3.4%20RTL-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel Serverless](https://img.shields.io/badge/Vercel-Serverless%20API-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)
[![OWASP Top 10](https://img.shields.io/badge/Security-OWASP%20Top%2010%20%2B%20LLM01-dc2626?style=for-the-badge&logo=owasp&logoColor=white)](./SECURITY_TEST_REPORT.md)

---

## 1. System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind RTL)"]
        TOP["TopBar.jsx (Role Isolation / Guest Switcher)"]
        GUARD["Guest Read-Only Guard (requireAuthForAction)"]
        SEC["securityGuard.js (OWASP A01/A03/A04 + LLM01)"]
        VIEWS["4 Isolated Role Views"]
        TOP --> GUARD --> SEC --> VIEWS
    end

    subgraph Serverless["Vercel Serverless Functions (/api)"]
        OTP["/api/send-otp.js (Gmail SMTP & Telegram Bot)"]
        TGLINK["/api/telegram-link.js (@username Handshake)"]
        RESET["/api/reset-password.js (Admin Password Reset)"]
    end

    subgraph Data["Supabase PostgreSQL + Auth + RLS"]
        DB["tickets | messages | orders | policies | approval_requests"]
        OTPDB["otp_codes (6-digit, 10-min TTL, single-use)"]
        AUDIT["audit_logs (Immutable Before/After Snapshots)"]
    end

    VIEWS -->|"Validated Queries & Mutations"| DB
    VIEWS -->|"2FA / Password Reset / Link"| Serverless
    Serverless -->|"Service Role Admin"| OTPDB
    Serverless -->|"SMTP / Telegram API"| EXT["Gmail SMTP / Telegram Bot API"]
    DB -->|"Every State Change & Security Alert"| AUDIT
    VIEWS -->|"Webhook Headers + PII Masking"| N8N["VITE_N8N_INTAKE_WEBHOOK"]
```

---

## 2. Strictly Isolated 4-Role RBAC Matrix

When unauthenticated (`authUser === null`), visitors can browse all 4 views in **Guest Read-Only Mode**; any write/mutation action is intercepted by `requireAuthForAction` and prompts login. Once authenticated, the Quick Preview Switcher is completely hidden and the user is locked to their assigned role.

| Capability / View | `Customer` (عميل) | `Support Agent` (أخصائي دعم) | `Supervisor` (مشرف) | `Security Admin` (مسؤول أمن المعلومات) |
| :--- | :---: | :---: | :---: | :---: |
| **Submit, Edit & Delete Own Tickets** | ✅ | ❌ | ❌ | ❌ |
| **Direct Escalation (`Report Ticket`)** | ✅ | ❌ | ❌ | ❌ |
| **View All Tickets & Grounded Policy Replies** | ❌ | ✅ | ❌ | ❌ |
| **Approve / Reject Low-Tier Requests (`≤ 1,000 EGP`)** | ❌ | ✅ | ✅ | ❌ |
| **Approve / Reject High-Value Requests (`> 1,000 EGP`)** | ❌ | ❌ (Escalated) | ✅ | ❌ |
| **Override Customer Escalations & Full Audit Inspector** | ❌ | ❌ | ✅ | ❌ |
| **Read-Only Security Alert Counter** | ❌ | ❌ | ✅ | ✅ |
| **SOC Incident Stream & OWASP 10-Test Self-Runner** | ❌ | ❌ | ❌ | ✅ |
| **2FA Settings (Gmail / Telegram) & Password Change** | ✅ | ✅ | ✅ | ✅ |
| **Digital QR Identity Card (`WaselnaResolve`)** | ✅ | ✅ | ❌ (Excluded) | ✅ |

---

## 3. Enterprise Security & Governance Features

1. **Application & LLM Security Guard ([`src/security/securityGuard.js`](src/security/securityGuard.js))**
   - **OWASP LLM01 (Prompt Injection / Jailbreak)**: Blocks Arabic & English injection attempts before reaching `resolveApi.js` or `VITE_N8N_INTAKE_WEBHOOK`, logging `SECURITY_ALERT_PROMPT_INJECTION` (`HIGH`).
   - **OWASP A01 (RBAC & IDOR)**: Prevents cross-customer ticket access and cross-role privilege escalation, logging `SECURITY_ALERT_UNAUTHORIZED_ACCESS`.
   - **OWASP A03 & A04**: Strips `<script>`, `<iframe>`, and event handlers; blocks SQLi patterns; enforces a 5-tickets/minute sliding-window rate limiter; and maps PostgreSQL `23503` foreign-key errors into clean Arabic messages without leaking schema details.
   - **AI Webhook Guardrails**: Masks phone/email PII and attaches `X-Waselna-Security-Validated: true`, `X-Idempotency-Key`, and `X-Input-Hash` headers to outgoing n8n intake calls.

2. **Custom Dual-Channel OTP Pipeline (Zero Supabase Default Email Limits)**
   - **[`api/send-otp.js`](api/send-otp.js)**: Sends 6-digit HTML Arabic OTP emails directly via Gmail SMTP (`nodemailer`) or Telegram Bot messages (`TELEGRAM_BOT_TOKEN`), with automatic `public.users` chat ID lookup.
   - **[`api/telegram-link.js`](api/telegram-link.js)**: Performs a live `@username` handshake via `getMe` + `getUpdates` + `sendMessage` with [`@omars_team_waselna_resolve_otp_bot`](https://t.me/omars_team_waselna_resolve_otp_bot?start=link), verifying Telegram ownership before setting `telegram_verified = true`.
   - **[`api/reset-password.js`](api/reset-password.js)**: Verifies single-use OTPs in `public.otp_codes` and updates passwords server-side via `supabaseAdmin.auth.admin.updateUserById(...)` (never calling `supabase.auth.resetPasswordForEmail()`).

3. **2FA, Digital QR Identity Cards & Profile Security ([`ProfileSecurityModal.jsx`](src/components/ProfileSecurityModal.jsx))**
   - Supports enabling/disabling 2FA (`email` or verified `telegram`), OTP-verified password changes, and downloading/copying a signed JSON Digital QR Identity Card (`{ uid, name, role, app: "WaselnaResolve" }`) for Customers, Support Agents, and Security Admins.

4. **HITL Approvals, Customer Escalations & Interactive Audit Inspector**
   - **Customer Direct Escalation**: Unsatisfied customers can report resolved/closed/rejected tickets (`TICKET_REPORTED_TO_SUPERVISOR`) directly into the Supervisor's **Customer Escalations** queue for override.
   - **Interactive Audit Event Inspector**: Both Supervisor and Security Admin tables open full untruncated `before_json` / `after_json` modals on row click.

---

## 4. Quick Start & Environment Variables

### Installation
```bash
npm install
npm run dev
```

### Production Build & Lint
```bash
npm run lint
npm run build
```

### Environment Variables (`.env` / Vercel Dashboard)
| Variable | Scope | Description |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client & Server | Supabase project URL (`https://...supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Client | Supabase Anon / Publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY` also supported) |
| `VITE_N8N_INTAKE_WEBHOOK` | Client | Optional n8n AI intake webhook URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel Serverless | Used by `/api/reset-password.js`, `/api/send-otp.js`, and `/api/telegram-link.js` |
| `SMTP_USER` / `SMTP_PASS` | Vercel Serverless | Gmail address & App Password for `nodemailer` OTP delivery |
| `TELEGRAM_BOT_TOKEN` | Vercel Serverless | BotFather token for `@username` linking & Telegram OTP delivery |

> **Note:** When Supabase credentials are omitted locally, the app automatically runs in **Local Demo Mode** using realistic Egyptian e-commerce seed data in [`src/services/demoStore.js`](src/services/demoStore.js).

---

## 5. Evaluator Demo Walkthrough

1. **Guest Read-Only Preview**: Open the app without logging in and switch across all 4 tabs in the TopBar (`Customer`, `Support Agent`, `Supervisor`, `Security Admin`). Attempt any write action (e.g., submitting a ticket or approving a request) to verify the Guest Read-Only Guard opens `AuthModal`.
2. **Sign Up & Strict Role Lock**: Create an account with any of the 4 roles. Confirm the Quick Preview Switcher disappears and only the assigned role view is accessible.
3. **Telegram Handshake & 2FA**: Open **الأمان والملف الشخصي**, link your Telegram `@username` via **فتح البوت (Start)** ([`@omars_team_waselna_resolve_otp_bot`](https://t.me/omars_team_waselna_resolve_otp_bot?start=link)) → **إرسال كود التوثيق**, verify the 6-digit code, and enable 2FA.
4. **Customer Escalation & Supervisor Override**: Submit a ticket as `Customer`, process/reject it as `Support Agent`, report it via **تصعيد / إبلاغ المشرف**, then log in as `Supervisor` to override it and inspect the untruncated `before_json`/`after_json` audit modal.
5. **SOC & OWASP Self-Test**: Log in as `Security Admin` and click **"تشغيل فحص الأمان والـ OWASP"** to execute all 10 live security tests (`10/10 PASS`).

---

**Engineered & Architected by Eng. Omar Akl (عمر عقل)** · [Live App](https://waselna-resolve.vercel.app/) · [Security Test Report](./SECURITY_TEST_REPORT.md)
