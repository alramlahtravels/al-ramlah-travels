# 04A — Auth, Master Search, Profile & Public Discovery Endpoints

## 1. `GET /CRM/LoginVerify.aspx`
- **Purpose**: Authenticates B2B agent credentials and issues `ASP.NET_SessionId` + `.ASPXAUTH` cookies.
- **Auth Required**: None (public).
- **Method**: `GET` (jQuery `$.ajax` omits `type`, defaulting to `GET`).
- **Query Parameters**:
  - `Arabic`: `false` | `true`
  - `username`: `<REDACTED_USERNAME>`
  - `password`: `<REDACTED_PASSWORD>` (with `#` manually replaced by `%23`)
  - `rememberme`: `'0'` | `'1'` (always `'0'` due to `#rememberme` vs `#RememberMe` casing bug)
  - `dt`: JS `new Date().toString()`
  - `TZ`: UTC offset hours (`new Date().getTimezoneOffset() / ±60`)
  - `dtLocalDate`: `DD/MM/YYYY` (`en-GB`)
- **Status Codes**: `200 OK`
- **Response (`text/html`)**:
  - `success` -> client redirects to `/CRM/Login.aspx`, which `302` redirects to `/CRM/Default.aspx` (note: legacy branches in `Login.aspx` JS also reference `TRV/Bookings2.aspx?login=true` and `Default.aspx?login=true`)
  - String containing `PasswordChange` -> redirect to `Profile/ChangePassword.aspx`
  - `updateprofile` -> redirect to `Profile/MyProfile.aspx`
  - `RegionalSettingsIssues` -> `"Login Failed!"`
  - Other string -> error message rendered inline via `.html(...)`

---

## 2. `GET /CRM/Logout.aspx`
- **Purpose**: Terminates ASP.NET Forms Authentication session and redirects to `/CRM/Login.aspx`.
- **Auth Required**: Session cookie.
- **Status Codes**: `302 Found` -> `/CRM/Login.aspx`.

---

## 3. `GET /CRM/DevMasterCB.aspx` (Global Master-Page AJAX Dispatcher — All 8 `QueryType`s)
- **Purpose**: Serves global top-bar search across Bookings, Vouchers, Mutamers, Passports, Confirmations, and EULA read/acknowledge checks across every `DevMaster.Master` WebForms page.
- **Auth Required**: Yes (returns literal string `"{Logout}"` when unauthenticated/expired).
- **Complete `QueryType` Dispatch Matrix**:

| # | `QueryType` | Exact Query Parameters | Live Verified / Observed Response |
|---:|---|---|---|
| 1 | `EulaIsRead` | `QueryType=EulaIsRead` | **Verified live (`200 OK`, `text/html`, 29 B)**: `{ "NoticeRead": "False" }` |
| 2 | `UpdateEulaIsRead` | `QueryType=UpdateEulaIsRead` | Extracted from `/CRM/Notice.aspx` `#btnSearch` (`Continue` button); marks notice read and redirects to `Default.aspx` *(WRITE — not invoked)* |
| 3 | `SearchAll` | `QueryType=SearchAll&search={term}` | HTML search results table fragment injected into `#divResult` on `Enter` in `#txtSearch` |
| 4 | `SearchPassport` | `QueryType=SearchPassport&search={passport}` *(commented legacy: `&Passport=`)* | HTML mutamer/passport search fragment |
| 5 | `SearchVoucher` | `QueryType=SearchVoucher&search={voucherNo}` *(commented legacy: `&Voucher=`)* | HTML voucher search fragment |
| 6 | `SearchMutamer` | `QueryType=SearchMutamer&search={name}` *(commented legacy: `&Mutamer=`)* | HTML mutamer name search fragment |
| 7 | `SearchBooking` | `QueryType=SearchBooking&Booking={bookingNo}` | HTML booking search fragment |
| 8 | `SearchConfirmation` | `QueryType=SearchConfirmation&Confirmation={confNo}` | **Verified live (`200 OK`, 172 B for `Confirmation=UR-`)**: `<div class='alert alert-info'>...<strong>Message!</strong> No Records found! </div>` |

---

## 4. `GET /Customers/SearchCustomers`
- **Purpose**: Autocomplete lookup used by internal staff on `/UMR/Register` and `/TIK/TicketGroupRegister` (disabled for logged-in B2B customer accounts, which are locked to their own `CustomerOid`).
- **Query Parameters**: `query={optionalSearchString}`
- **Headers**: `Accept: application/json`
- **Observed Live Response** (both authenticated B2B agent and unauthenticated):
  - Status: `200 OK`, `Content-Type: application/json; charset=utf-8`
  - Body: `[]` (2 bytes — B2B agent accounts cannot enumerate other sub-agencies through this MVC controller, unlike the `Bookings.aspx` `ddlCustomer` WebForms leak!)
- **Expected Staff Item Shape** (from JS `renderList`): `[{ "Id": "<GUID>", "Text": "<REDACTED_CUSTOMER_NAME>" }]`.

---

## 5. Profile, Logo Upload & Notice Endpoints
- `GET /CRM/profile/MyProfile.aspx` (`200 OK`, `62,142` B) — Renders agency address/contact form (`txtAddress1`, `txtAddress2`, `txtCity`, `txtEmail`, `txtMobile`, `txtPhone`) with `isPostbackInitiated` double-submit guard.
- `GET /CRM/Profile/ChangePassword.aspx` (`200 OK`, `56,976` B) — Renders password update form.
- `GET /CRM/Profile/ChangeLogo.aspx` (**Live verified in Pass 2**: `200 OK`, `63,639` B) — Sub-agency voucher/invoice branding upload screen using DevExpress `ASPxUploadControl1` (`dxucControl_Glass`). Instructs: *"Step 1: Browse PNG file with maximum resolution 144x100px · Step 2: Press button 'Upload' to upload file · Step 3: Press button 'Save' to finish the proess."* *(sic)* (`ctl00$MainPane$MainContent$btnSave`).
- `GET /CRM/Notice.aspx` (`200 OK`, `49,591` B) — Displays EULA / announcement notice and `Continue` button (`#btnSearch`) backed by `DevMasterCB.aspx?QueryType=UpdateEulaIsRead`.

---

## 6. Unauthenticated Discovery & OpenAPI / Metadata Probes (`Pass 2 Verified`)

| Probe Target | HTTP Status | `Content-Type` | Length | Live Forensic Finding |
|---|---:|---|---:|---|
| `GET /robots.txt` | `404` | `text/html; charset=utf-8` | 3,152 B | Standard IIS/ASP.NET `"The resource cannot be found."` HTML error |
| `GET /sitemap.xml` | `404` | `text/html; charset=utf-8` | 3,154 B | No XML sitemap on `.pk` CRM portal |
| `GET /swagger` | `404` | `text/html; charset=utf-8` | 3,146 B | Swashbuckle / Swagger UI is **not** installed |
| `GET /swagger/docs/v1` | `404` | `text/html; charset=utf-8` | 3,162 B | No OpenAPI JSON spec exposed |
| `GET /api/help` | `404` | `application/json; charset=utf-8` | 187 B | Returns verbose Web API error: `{"Message":"No HTTP resource was found...","MessageDetail":"No type was found that matches the controller named 'help'."}` (proves `IncludeErrorDetailPolicy.Always` is active on Web API 2!) |
