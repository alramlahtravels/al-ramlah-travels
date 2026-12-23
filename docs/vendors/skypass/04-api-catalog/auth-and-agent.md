# 04.1 — Auth, Dashboard & Agent Notifications (`skypass.pk`)

> **Domain Scope**: **12 unique contracts** (**8 live-verified** across **`9` live HTTP requests** + **4 statically extracted**, zero write/logout mutations invoked).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#1`–`#12` 1:1.

---

## 1. Domain Contract Summary

| # | Method | Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 1 | `GET` | `/login` | Public | **200 Live (21,928 B, 920 ms)** | Laravel Blade login form (`id="main_author_form"`), sets initial cookies |
| 2 | `POST` | `/login` | Public | **302 Live -> `/agent-dashboard` (382 B, 1,004 ms)** | Standard Laravel email+password auth; **0 CAPTCHA, 0 2FA** |
| 3 | `GET` | `/register` | Public | **Live 2× (Unauth 200 61,498 B / Auth 302 358 B)** | 10-field B2B agent registration form; auth hits redirect to `/dashboard` |
| 4 | `GET` | `/forgot-password` | Public | **302 Live -> `/dashboard` (358 B, 688 ms)** | Probed with active session (guest middleware redirected to `/dashboard`) |
| 5 | `GET` | `/agent-dashboard` | Session | **200 Live (30,536 B, 685 ms)** | Post-login dual-engine landing hub (Group Tickets vs Umrah Packages API) |
| 6 | `GET` | `/notification_agent` | Session | **200 Live (25,047 B, 624 ms)** | Full agent notifications archive table (`4` columns, `0` rows) |
| 7 | `GET` | `/agents/count-notification` | Session | **200 Live (11 B, 765 ms)** | Unread notification counter JSON (`{"count":0}`) |
| 8 | `GET` | `/agents/get-notification` | Session | **200 Live (34 B, 879 ms)** | Topbar notification dropdown HTML fragment JSON |
| 9 | `POST` | `/register` | Public | Static (**WRITE — NEVER CALLED**) | Submits 10-field agency registration form |
| 10 | `GET` | `/logout` | Session | Static (**NEVER CALLED**) | Destroys Laravel session cookie; linked in both sidebars (`24` pages) |
| 11 | `GET` | `/agents/update-notification-view` | Session | Static (**STATE MUTATION — NEVER CALLED**) | Marks unread notifications as viewed when `#notification-btn` is clicked |
| 12 | `GET` | `/dashboard` | Session | Static (Redirect target only) | Laravel Breeze default `RouteServiceProvider::HOME` redirect target |

---

## 2. Live-Verified Endpoints (`8` Contracts / `9` Requests)

### 2.1 `GET /login` & `POST /login`
- **Live Capture**: `captures/unauth/login.html` (`21,928 B`, `200 OK`, `920 ms`) and `captures/auth/login-post-response.html` (`382 B`, `302 Found`, `1,004 ms`).
- **Form Structure (`id="main_author_form"`, `action="https://skypass.pk/login"`, `method="POST"`)**:

| Field | HTML Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `_token` | `hidden` | Yes | Laravel CSRF token (`<REDACTED_CSRF>`) |
| `email` | `email` | Yes | Registered B2B agent email (`<REDACTED_EMAIL>`) |
| `password` | `password` | Yes | Account password (`<REDACTED_PASSWORD>`) |
| `remember` | `checkbox` | No | Optional persistent remember-me token |

- **Response Behavior**:
  - Valid credentials return `HTTP 302 Found` with `Location: https://skypass.pk/agent-dashboard` and rotate both `XSRF-TOKEN` (`Max-Age=7200; path=/; samesite=lax`) and `skypass_travel_tours_session` (`Max-Age=7200; path=/; httponly; samesite=lax`).
  - **Security Gap**: Neither cookie includes the `Secure` attribute despite being served exclusively over HTTPS behind Sucuri/Cloudproxy (`upgrade-insecure-requests`). No CAPTCHA, OTP, or TOTP challenge is enforced.

### 2.2 `GET /register` (Unauthenticated `200` + Authenticated `302`) & `POST /register` (Static)
- **Live Captures**: `captures/unauth/register-unauth.html` (`61,498 B`, `200 OK`, `682 ms`) and `captures/unauth/register.html` (`358 B`, `302 Found -> https://skypass.pk/dashboard`, `705 ms`).
- **Registration Form (`id="main_author_form"`, `action="https://skypass.pk/register"`, `method="POST"` — WRITE NEVER CALLED)**:

| Field | HTML Type | Required | Purpose |
| :--- | :--- | :---: | :--- |
| `_token` | `hidden` | Yes | Laravel CSRF token |
| `name` | `text` | Yes | Primary contact / owner full name |
| `agent_company` | `text` | Yes | Travel agency legal / trading name |
| `email` | `email` | Yes | Unique login email |
| `mobile` | `text` | Yes | Agency phone / WhatsApp number |
| `address` | `text` | Yes | Physical office street address |
| `city` | `text` | Yes | City selector / text input |
| `country` | `text` | Yes | Country field |
| `password` | `password` | Yes | Account password |
| `password_confirmation` | `password` | Yes | Laravel `confirmed` rule verification field |

### 2.3 `GET /forgot-password` & `GET /dashboard` (Static Redirect Target)
- **Live Capture**: `captures/unauth/forgot-password.html` (`358 B`, `302 Found`, `688 ms`).
- **Architectural Finding**: When an authenticated session requests `/register` or `/forgot-password`, Laravel's `RedirectIfAuthenticated` (`guest`) middleware redirects to `Location: https://skypass.pk/dashboard` instead of `/agent-dashboard` — proving the app retained Laravel Breeze/Jetstream's default `HOME = '/dashboard'` constant alongside a custom `/agent-dashboard` login redirect.

### 2.4 `GET /agent-dashboard`
- **Live Capture**: `captures/auth/dashboard.html` (`30,536 B`, `200 OK`, `685 ms`).
- **UI Structure**: Clean two-card launcher (`.agent-dashboard-actions`) with zero KPI tables or balance counters:
  1. **Blue Card (`.agent-dashboard-card--blue`)**: *"Group Tickets — Click To Book Now"* → links to `/agents/book-group-tickets` (background image `/uploads/airline_images/tickting.png` — note vendor typo `tickting.png`).
  2. **Orange Card (`.agent-dashboard-card--orange`)**: *"Umrah Group Packages — Click To Book Now"* → links to `/agents/book-umrah-packages-api` (background image `/uploads/airline_images/umrah.png`).
- **Absence of Profile / Sub-User Management**: Unlike KPT Travels or Travels Network, zero profile-edit, password-change, or sub-agent staff CRUD routes exist in either authenticated sidebar.

### 2.5 `GET /notification_agent`
- **Live Capture**: `captures/auth/notification_agent.html` (`25,047 B`, `200 OK`, `624 ms`).
- **Table Schema**: 4 columns (`Type`, `Status`, `Created_at`, `Message`), `0` rows on the audit account. Uses the ticketing sidebar shell.

### 2.6 `GET /agents/count-notification` & `GET /agents/get-notification`
- **Live Captures**: `captures/api/count-notification.json` (`11 B`, `200 OK`, `765 ms`) and `captures/api/get-notification.json` (`34 B`, `200 OK`, `879 ms`).
- **Verbatim Responses**:
```json
// GET /agents/count-notification
{"count":0}

// GET /agents/get-notification
{"error":false,"notifications":""}
```
- **Client Invocation Note**: Every authenticated page injects `getNotificationCounts()` and `getNotifications()` with `jQuery.ajax({ type: "GET", async: false, dataType: "json", headers: { 'X-CSRF-TOKEN': '<REDACTED_CSRF>' } })`. Note that the 15-second `setInterval(getNotificationCounts, 15000)` loop is commented out in production (`// setInterval(...)`), preventing automatic background polling, while synchronous `async: false` XHR blocks the UI thread whenever triggered.

---

## 3. Static-Only Contracts (`4` Contracts — Never Invoked)

1. **`POST /register`**: Self-service B2B agency onboarding submit handler (10 fields documented in Section 2.2).
2. **`GET /logout`**: Topbar/sidebar logout hyperlink present across all `24` authenticated HTML captures (`<a href="https://skypass.pk/logout">Logout</a>`). Uses `GET` rather than CSRF-protected `POST`, allowing trivial cross-site logout CSRF.
3. **`GET /agents/update-notification-view`**: Triggered synchronously (`async: false`, `X-CSRF-TOKEN`) on `$("#notification-btn").click()`. Expects JSON `{ error: boolean }` and hides `#unread-notification` when `!data.error`.
4. **`GET /dashboard`**: Default `guest`-middleware redirect target emitted on authenticated requests to `/register` and `/forgot-password`.
