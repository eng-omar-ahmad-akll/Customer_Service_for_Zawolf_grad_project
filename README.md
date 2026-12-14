# Waselna Resolve (وصلنا ريزولف)

> **Engineered & Architected by Eng. Omar Akl** · Full-Stack & Cybersecurity Engineering
>
> **[Live App: waselna-resolve.vercel.app](https://waselna-resolve.vercel.app/)**
>
> An enterprise-grade **Customer Resolution, Identity & Security Governance Hub** built for Egyptian & Arabic e-commerce operations — featuring Zero-Trust Guest Read-Only mode, strict 4-role RBAC isolation, HMAC-SHA256 Dual-Channel OTP (Gmail SMTP & Verified Telegram Bot Handshake), Digital QR Identity Cards, Human-in-the-Loop (HITL) financial approvals, and a live SOC & OWASP Top 10 Self-Test Center.

[![Live Deployment](https://img.shields.io/badge/Live%20App-waselna--resolve.vercel.app-10b981?style=for-the-badge&logo=vercel&logoColor=white)](https://waselna-resolve.vercel.app/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3.4%20RTL-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel Serverless](https://img.shields.io/badge/Vercel-Serverless%20API-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)
[![OWASP Top 10](https://img.shields.io/badge/OWASP%20Top%2010-Hardened-dc2626?style=for-the-badge&logo=owasp&logoColor=white)](./SECURITY_TEST_REPORT.md)
[![Security Suite](https://img.shields.io/badge/Security%20Suite-10%2F10%20PASS-16a34a?style=for-the-badge)](./SECURITY_TEST_REPORT.md)

---

## 1. End-to-End System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind RTL)"]
        TOP["TopBar.jsx (4-Role Isolation / Guest Switcher)"]
        GUARD["Zero-Trust Guest Guard (requireAuthForAction)"]
        SEC["securityGuard.js (OWASP A01/A03/A04 + LLM01)"]
        VIEWS["Customer | Support Agent | Supervisor | Security Admin (SOC)"]
        TOP --> GUARD --> SEC --> VIEWS
    end

    subgraph Serverless["Vercel Serverless Security & Identity Pipeline (/api)"]
        CRYPTO["_otpCrypto.js (HMAC-SHA256 + timingSafeEqual)"]
        OTP["/api/send-otp.js (Gmail SMTP & Telegram Bot)"]
        TGLINK["/api/telegram-link.js (@omars_team_waselna_resolve_otp_bot)"]
        CHEMAIL["/api/change-email.js (Admin Email Update)"]
        RESET["/api/reset-password.js (Admin Password Reset)"]
        OTP --> CRYPTO
        TGLINK --> CRYPTO
        CHEMAIL --> CRYPTO
        RESET --> CRYPTO
    end

    subgraph Data["Supabase PostgreSQL + Auth + RLS"]
        DB["tickets | messages | orders | policies | approval_requests"]
        OTPDB["otp_codes (6-digit, 10-min TTL, single-use)"]
        AUDIT["audit_logs (Immutable Before/After Snapshots + 23503 Masking)"]
    end

    VIEWS -->|"Sanitized Queries & Mutations"| DB
    VIEWS -->|"2FA / Email Change / Reset / TG Link"| Serverless
    Serverless -->|"Service Role Admin"| OTPDB
    Serverless -->|"Gmail SMTP / Telegram Bot API"| EXT["Gmail SMTP / @omars_team_waselna_resolve_otp_bot"]
    DB -->|"Every State Change & Security Alert"| AUDIT
    VIEWS -->|"Pre-Vetted Webhook + PII Masking"| N8N["VITE_N8N_INTAKE_WEBHOOK (AI/LLM Triage Ready)"]
```

---

## 2. Strictly Isolated 4-Role Access Control Matrix

Unauthenticated visitors (`authUser === null`) can browse all 4 views in **Zero-Trust Guest Read-Only Mode**; any write/mutation attempt is intercepted by `requireAuthForAction` and prompts login. Once authenticated, the Quick Preview Switcher is completely hidden and the session is locked to the user's assigned role.

| Capability / Permission | `Customer` (عميل) | `Support Agent` (أخصائي دعم) | `Supervisor` (مشرف) | `Security Admin` (مسؤول أمن المعلومات) |
| :--- | :---: | :---: | :---: | :---: |
| **Create, Edit (All Non-Closed) & Delete Own Tickets** | ✅ | ❌ | ❌ | ❌ |
| **Direct Escalation (`Report Ticket to Supervisor`)** | ✅ | ❌ | ❌ | ❌ |
| **View Ticket Queue & Send Grounded Policy Replies** | ❌ | ✅ | ❌ | ❌ |
| **Approve / Reject Low-Tier Requests (`≤ 1,000 EGP`)** | ❌ | ✅ | ✅ | ❌ |
| **Approve / Reject High-Value Requests (`> 1,000 EGP`)** | ❌ | ❌ (Escalated) | ✅ | ❌ |
| **Override Customer Escalations & Full Audit Inspector** | ❌ | ❌ | ✅ | ❌ |
| **Read-Only Security Alert Counter** | ❌ | ❌ | ✅ | ✅ |
| **SOC Incident Stream, Full-Payload Modal & 10-Test Runner** | ❌ | ❌ | ❌ | ✅ |
| **Dual-Channel 2FA, Change Email & Password Change** | ✅ | ✅ | ✅ | ✅ |
| **Digital QR Identity Card (`WaselnaResolve`)** | ✅ | ✅ | ❌ (Excluded) | ✅ |

---

## 3. Core Security, Identity & Governance Capabilities

1. **HMAC-SHA256 Dual-Channel OTP Pipeline (Zero Supabase Email Rate Limits)**
   - [`api/_otpCrypto.js`](api/_otpCrypto.js): Signs stateless `otpToken` payloads (`base64url` + `HMAC-SHA256` with `timingSafeEqual`) for 100% reliable verification alongside `public.otp_codes` DB rows.
   - [`api/send-otp.js`](api/send-otp.js): Delivers 6-digit HTML Arabic OTPs via **Gmail SMTP (`nodemailer`)** or **Telegram Bot API**.
   - [`api/telegram-link.js`](api/telegram-link.js): Performs a live `@username` ownership handshake via [`@omars_team_waselna_resolve_otp_bot`](https://t.me/omars_team_waselna_resolve_otp_bot?start=link) (`getMe` + `getUpdates` + `sendMessage`) before setting `telegram_verified = true`.
   - [`api/change-email.js`](api/change-email.js) & [`api/reset-password.js`](api/reset-password.js): Execute OTP-verified email updates and password resets server-side via `supabaseAdmin.auth.admin.updateUserById(...)` without triggering Supabase's built-in email limits.

2. **Cryptographic Digital QR Identity Cards (`qrcode.react`)**
   - Rendered inside [`ProfileSecurityModal.jsx`](src/components/ProfileSecurityModal.jsx) encoding `{ uid, name, role, app: "WaselnaResolve" }` with Copy UID and Download SVG controls for `Customer`, `Support Agent`, and `Security Admin` roles (strictly excluded for `Supervisor`).

3. **Human-in-the-Loop (HITL) Governance, Escalations & Audit Inspector**
   - **Customer Direct Escalation**: Customers can report `Resolved`, `Closed`, or `Rejected` tickets (`TICKET_REPORTED_TO_SUPERVISOR`) directly into the Supervisor's **Customer Escalations** queue for override.
   - **Real-Time Synced Ticket Editing**: Editing a ticket updates both `tickets` and `messages` and reflects immediately in the `"رسالتك"` bubble.
   - **Full-Payload Audit Event Inspector**: Clickable rows in both `SupervisorView.jsx` and `SocSecurityPanel.jsx` open untruncated `before_json` / `after_json` inspection modals.
   - **Database Error Sanitization**: `mapDatabaseError()` masks PostgreSQL `23503` foreign-key constraints and internal schema details behind friendly Arabic messages.

---

## 4. Environment Variables Reference

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client & Server | Supabase project URL (`https://...supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Client | Supabase Anon / Publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY` supported) |
| `VITE_N8N_INTAKE_WEBHOOK` | Client | Modular webhook endpoint for upcoming AI/LLM triage integration |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel Serverless | Admin key for `/api/change-email.js`, `/api/reset-password.js`, `/api/send-otp.js`, and `/api/telegram-link.js` |
| `SMTP_USER` / `SMTP_PASS` | Vercel Serverless | Gmail address & App Password for `nodemailer` OTP delivery |
| `TELEGRAM_BOT_TOKEN` | Vercel Serverless | Bot token for `@omars_team_waselna_resolve_otp_bot` |

---

## 5. Evaluator Demo Walkthrough (`https://waselna-resolve.vercel.app/`)

1. **Zero-Trust Guest Preview**: Visit [waselna-resolve.vercel.app](https://waselna-resolve.vercel.app/) without logging in and browse all 4 views (`Customer`, `Support Agent`, `Supervisor`, `Security Admin`). Click any action button (e.g., submit ticket, approve, or run SOC test) to verify `requireAuthForAction` blocks the mutation and opens `AuthModal`.
2. **Sign Up & Role Lock**: Register an account in any of the 4 roles. Confirm the Quick Preview Switcher disappears and only the assigned role workspace is accessible.
3. **Telegram Handshake, Change Email & 2FA**: Open **الأمان والملف الشخصي**, link your `@username` via [`@omars_team_waselna_resolve_otp_bot`](https://t.me/omars_team_waselna_resolve_otp_bot?start=link), test **تغيير البريد الإلكتروني**, and enable Dual-Channel 2FA.
4. **Edit, Escalate & Inspect Audit Trail**: Edit a customer ticket and verify immediate `"رسالتك"` sync; report a resolved/rejected ticket to the Supervisor; log in as `Supervisor` to override it and click any row in `audit_logs` to inspect untruncated `before_json`/`after_json` snapshots.
5. **SOC & OWASP Self-Test**: Log in as `Security Admin` and click **"تشغيل فحص الأمان والـ OWASP"** to execute all 10 live security tests (`10/10 PASS`).

---

**Engineered & Architected by Eng. Omar Akl** · Full-Stack & Cybersecurity Engineering · Modular webhook pipeline ready for upcoming AI/LLM triage integration · [Security Test Report](./SECURITY_TEST_REPORT.md)
