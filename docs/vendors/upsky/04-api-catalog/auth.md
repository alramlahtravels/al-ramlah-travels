# 04A — Auth, Session & Account Endpoints

## 1. `GET /` (Root Redirect Gate)

- **Auth**: Public
- **Observed Response (Unauthenticated)**:
  - Status: `302 Found`
  - `Location: https://upsky.pk/agent-login.php?red=1`
  - `Set-Cookie: PHPSESSID=<REDACTED>; path=/`
  - `x-processing-time: 0.009`
- **Observed Response (Authenticated)**: Serves `/index.php` (`200 OK`).

---

## 2. `GET /agent-login.php` & `GET /agent-registration-new.php`

- **Auth**: Public
- **Query Params on `agent-login.php`**:
  - `red` (optional, string): `"1"` when redirected from `/`.
  - `location` (optional, URL-encoded path): e.g., `%2Fall-departure-umrah.php`, `%2Fall-departure.php`, `%2Fcompact_view.php` (referenced in legacy V1 templates).
- **Observed Response (`agent-login.php`)**:
  - Status: `200 OK`, `text/html; charset=UTF-8`, `~86 KB`, Brotli compressed.
  - Renders two `<form>` blocks (Agent Login + `#pwdModal` Forgot Password modal) plus `"Register Now"` / `"Sign Up"` links to `agent-registration-new.php`.
  - Note client-side input guard on `#ag_code`: `oninput="if (this.value.match(/[^0-9]/g)) { this.value = this.value.replace(/[^0-9]/g, ''); }"` (numeric-only agency code enforcement).
- **Observed Response (`GET /agent-registration-new.php` when authenticated)**:
  - Redirects (`302` → `200 OK`) to `https://upsky.pk/index.php` (`71,556 B`).

---

## 3. `POST /agent-login.php` (Agent Sign-In)

- **Auth**: Public (establishes `PHPSESSID`)
- **Content-Type**: `application/x-www-form-urlencoded`
- **Request Body**:

| Field | Type | Required | Description |
| :--- | :--- | :-: | :--- |
| `ag_code` | `string` | Yes | Agency code assigned by UpSky (`<REDACTED>`). |
| `csemail` | `email` | Yes | Agency registered email (`<REDACTED>`). |
| `cspass` | `password` | Yes | Agency password (`<REDACTED>`). |
| `login_btn` | `string` | Yes | Submit button trigger (`""` or `"Login"`). |

- **Success Response**: `302 Found` → `Location: https://upsky.pk/index.php` with authenticated `PHPSESSID`.
- **Failure Response**: Re-renders `/agent-login.php` with error alert.

---

## 4. `POST /agent-login.php` (Password Recovery Modal)

- **Auth**: Public *(Not invoked during read-only audit)*
- **Content-Type**: `application/x-www-form-urlencoded`
- **Request Body**:
  - `csemail` (`email`, required)
  - `sendpassword` (`string`, submit trigger)

---

## 5. `GET /logout.php`

- **Auth**: Session (`Cookie: PHPSESSID=<REDACTED>`) *(Not invoked during audit)*
- **Behavior**: Destroys PHP session and redirects to `/agent-login.php`. Also referenced as `../../logout.php` from `newusers/` templates.

---

## 6. `GET / POST /newusers/change-password.php`

- **Auth**: Session
- **GET Response**: `200 OK`, `28.1 KB` HTML (note residual page title `"Change Password at Kahror Pacca Travels Pakistan"`).
- **POST Payload** *(documented statically, not invoked)*:
  - `oldpass` (`password`)
  - `newpass` (`password`)
  - `repass` (`password`)
  - `change_pas` (submit button)

---

## 7. `GET / POST /newusers/my-profile.php` (and `/newusers/index.php` inline profile form)

- **Auth**: Session
- **GET Response**: `200 OK`, `28.4 KB` HTML.
- **POST Payload** (`multipart/form-data`, *documented statically, not invoked*):
  - `name` (`string` — agency/user display name)
  - `email` (`email`)
  - `first_name` (`string` — contact person name)
  - `now_phone` (`string`)
  - `now_city` (`string`)
  - `now_country` (`string`)
  - `image` (`file` — agency logo/avatar; rendered inside `package2/poster.php`!)
  - `change_pas` (submit button name reused from password template)
