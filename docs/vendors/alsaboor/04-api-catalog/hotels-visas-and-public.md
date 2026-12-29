# 04.5 — Hotels, Visas, Calculator & Public / SEO Pages API Catalog

> **Scope**: Empty Haramain hotel rate tables (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`), auth-looping Umrah Calculator (`/umrah_calculator.php`), empty Visas marketplace (`/all-visas.php`), absent Transport Rates (`/transport-rates.php`), public corporate pages (`/about-us.php`, `/contact-us.php`), and missing crawler files (`/robots.txt`, `/sitemap.xml`).
> **Reconciled Count**: **12 unique contracts** (**9 live-verified** across **`9`** live HTTP calls + **3 static-only**). Zero hotel/visa inquiries or filter writes were posted.
> **Sync Verdict**: **SKIP ALL ROUTES IN THIS MODULE** during `alsaboor_mcp` sync — every hotel, visa, transport, and calculator endpoint on `alsaboorportal.com` currently carries `0` live rows, `302` auth loops, or `404` responses.

---

## 1. Live-Verified Contracts (9 Contracts / 9 Live Requests)

### 1.1 `GET /makkah-hotels-rates.php` (#85) & `GET /madina-hotels-rates.php` (#86)
- **Observed**:
  - `/makkah-hotels-rates.php` (`10-makkah-hotels-rates.html`): `HTTP 200`, `35,625 B`, `521 ms`, `<title>Makkah Hotels Rate | AL-SABOOR GROUP</title>`.
  - `/madina-hotels-rates.php` (`11-madina-hotels-rates.html`): `HTTP 200`, `35,413 B`, `544 ms`, `<title>MADINA Hotel Rates | AL-SABOOR GROUP</title>`.
- **Live Inventory**: **`0` contracted hotel rate rows** and **`0` hotel dropdown entries** on both pages (only generic filter options: `All Rating`, `★`–`★★★★★`, `All Distances`, `All Hotels`). Contrasts sharply with KPT Travels (`24` Makkah + `13` Madinah live SAR rows).

### 1.2 `GET /umrah_calculator.php` (#87) — **Authenticated `302` Redirect Loop Bug**
- **Observed (`12-umrah-calculator.html`)**: `HTTP 302 Found` → `Location: https://alsaboorportal.com/agent-login.php?red=1`, `2 B`, `462 ms` — **EVEN WHILE HOLDING A VALID AUTHENTICATED `PHPSESSID`** (requested `16.3s` after `200 OK` on `/madina-hotels-rates.php` and followed by `200 OK` on `/newusers/bank-details.php` using the exact same session!).
- **Root Cause**: Legacy Journey Online module permission check or mismatched PHP `$_SESSION` key disables the Umrah Calculator for standard B2B accounts (`Debit ID`). **Do NOT probe `/umrah_calculator.php` in `alsaboor_mcp`** — an automated runner must never misclassify this `302 -> agent-login.php?red=1` as global session expiry!

### 1.3 `GET /all-visas.php` (#88)
- **Observed (`48-all-visas.html`)**: `HTTP 200`, `84,064 B`, `930 ms`, `<title>All Visas Suppliers Rates at Agent1 | Best B2b Marketplace for Travel Agents</title>`.
- **Live Inventory**: **`0` active visa rows**. Contains leftover `https://agent1.pk/all-visas.php` link and `3` uninvoked self-POST forms (`book_now_visa` multipart + `2` legacy description forms).

### 1.4 `GET /transport-rates.php` (#89)
- **Observed (`47-transport-rates.html`)**: `HTTP 404`, `4,511 B`, `712 ms` — Hostinger generic `404` HTML page (`<title>This Page Does Not Exist</title>`).

### 1.5 `GET /about-us.php` (#90) & `GET /contact-us.php` (#91)
- **`/about-us.php` (`43-about-us.html`)**: `HTTP 200`, `38,031 B`, `660 ms`, **`<title>About Us - Fly Etimad</title>`** (unrebranded Journey Online template).
- **`/contact-us.php` (`44-contact-us.html`)**: `HTTP 200`, `42,241 B`, `686 ms`, **`<title>Contact Us - Fly Etimad</title>`** — displays Al-Saboor HQ contact details (`Abdullah Chaudhry Centre, 4-Industrial Block, Main Boulevard, Allama Iqbal Town, Lahore`, landline `042-37800653-54`, emails `alsaboor47@gmail.com` & `saboortravel@yahoo.com`).

### 1.6 `GET /robots.txt` (#92) & `GET /sitemap.xml` (#93)
- **`/robots.txt` (`34-robots.txt`)**: `HTTP 404`, `4,511 B`, `529 ms` (`SEC-06`).
- **`/sitemap.xml` (`35-sitemap.xml`)**: `HTTP 404`, `4,511 B`, `481 ms` (`SEC-06`).

---

## 2. Static-Only Contracts (3 Contracts — NEVER CALLED)

| # | Method | Path | Source Files | Parameters / Semantics |
| :-: | :---: | :--- | :--- | :--- |
| 94 | `POST` | `/makkah-hotels-rates.php` | `10-makkah-hotels-rates.html` | Sidebar filter self-POST (`rating`, `distance`, `hotel`, `subtn`). |
| 95 | `POST` | `/madina-hotels-rates.php` | `11-madina-hotels-rates.html` | Sidebar filter self-POST (`rating`, `distance`, `hotel`, `subtn`). |
| 96 | `POST` | `/all-visas.php` | `48-all-visas.html` | **WRITE**: `multipart/form-data` visa deal checkout (`visa_deal_id`, `visa_name`, `price`, `b_currency`, `roe`, `no_of_paxes`, `for_total`, `for_pkr_total`, `book_now_visa`) + `2` legacy admin/supplier visa description forms (`short_desc`, `requirements`, `description`, `book_now`). |
