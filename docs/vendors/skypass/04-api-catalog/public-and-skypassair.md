# 04.5 — Public Storefront (`skypass.pk`) & Separate Entity (`skypassair.com`)

> **Domain Scope**: **20 unique first-party contracts** (**11 live-verified** across **`11` live HTTP requests** [`6` `skypass.pk` + `5` `www.skypassair.com`] + **9 statically extracted**, zero logins/mutations on `skypassair.com`).
> **Reconciliation**: Matches [INDEX.md](./INDEX.md) rows `#42`–`#61` 1:1.
> **Entity Disambiguation Verdict**: **`www.skypassair.com` ("Skypass Air Travels", Batkhela KP, Cubix Solution) is 100% CONFIRMED to be a completely separate business entity** from `skypass.pk` ("SKY PASS TRAVEL AND TOURS PVT LTD", Blue Area, Islamabad).

---

## 1. Domain Contract Summary

| # | Method | Host / Path | Auth | Status / Mode | Notes |
| :-: | :---: | :--- | :---: | :--- | :--- |
| 42 | `GET` | `skypass.pk/` | Public | **200 Live (56,303 B, 610 ms)** | Public AndTour homepage with 2 flight search forms (`/agents/search-tickets`) |
| 43 | `GET` | `skypass.pk/about` | Public | **200 Live (47,013 B, 716 ms)** | Corporate overview (*"SkyPass Travels & Tours"*) |
| 44 | `GET` | `skypass.pk/packages` | Public | **200 Live (31,669 B, 730 ms)** | Stale 2023 static brochure cards (mislabelled *"Dubai / Sharjah"* on Umrah cards!) |
| 45 | `GET` | `skypass.pk/contact` | Public | **200 Live (30,090 B, 739 ms)** | Blue Area Islamabad HQ; contact form points to dead `andit.co` demo URL |
| 46 | `GET` | `skypass.pk/robots.txt` | Public | **404 Live (6,603 B, 617 ms)** | Missing `robots.txt` (Laravel custom 404 HTML) |
| 47 | `GET` | `skypass.pk/sitemap.xml` | Public | **404 Live (6,603 B, 564 ms)** | Missing XML sitemap (Laravel custom 404 HTML) |
| 48 | `GET` | `www.skypassair.com/` | Public | **200 Live (55,019 B, 1,103 ms)** | Separate Batkhela KP portal; inline `/Agent/login` hero form; `b2_session` (`Secure`) |
| 49 | `GET` | `www.skypassair.com/aboutUs` | Public | **200 Live (23,966 B, 616 ms)** | *"Skypass Air Travels"* company profile (`10+ Years Of Excellence`) |
| 50 | `GET` | `www.skypassair.com/contactUs` | Public | **200 Live (18,114 B, 711 ms)** | Batkhela KP office, `0932-411653`, `bookings@skypassair.com`, Cubix Solution credit |
| 51 | `GET` | `www.skypassair.com/robots.txt` | Public | **404 Live (2,844 B, 650 ms)** | Missing `robots.txt` on Hostinger/Laravel |
| 52 | `GET` | `www.skypassair.com/sitemap.xml` | Public | **404 Live (2,844 B, 613 ms)** | Missing XML sitemap on Hostinger/Laravel |
| 53 | `GET` | `skypass.pk/contact.html` | Public | Static (Broken template link) | Unconverted AndTour static `.html` href across 6 public pages |
| 54 | `GET` | `skypass.pk/index.html` | Public | Static (Broken template link) | Unconverted AndTour static `.html` href on `/login` & `/register` |
| 55 | `GET` | `www.skypassair.com/Agent/login` | Public | Static (**NEVER CALLED**) | Cubix Solution B2B agent login page |
| 56 | `POST` | `www.skypassair.com/Agent/login` | Public | Static (**NEVER CALLED**) | Hero login form (`_token`, `email`, `password`) on `www.skypassair.com/` |
| 57 | `GET` | `www.skypassair.com/Agent/register` | Public | Static (**NEVER CALLED**) | Cubix Solution B2B agent registration page |
| 58 | `GET` | `www.skypassair.com/Agent/forgot-password` | Public | Static (**NEVER CALLED**) | Password reset link inside hero login card |
| 59 | `GET` | `www.skypassair.com/index` | Public | Static (Navbar alias) | Home link in header/footer across all 3 captured pages |
| 60 | `GET` | `www.skypassair.com/about` | Public | Static (Secondary link) | Linked from `/aboutUs` |
| 61 | `GET` | `www.skypassair.com/destinations` | Public | Static (Secondary link) | Linked from `/aboutUs` |

---

## 2. `skypass.pk` Public Site Forensics (`6` Live + `2` Static)

- **Template Origin**: Built on the commercial **AndTour** HTML template (`/assets/css/{navber,responsive,style}.css`, `/assets/js/{add-form,custom,form-dropdown}.js`).
- **Observed Template Defects**:
  1. **Broken Contact Form Action (`#45`)**: `<form id="contact_form_content" action="https://andit.co/projects/html/and-tour/demo/!#">` still points to the AndTour theme author's external demo domain!
  2. **Stale Demo Brochure Content (`#44`)**: `/packages` displays hardcoded 2023 demo cards (*"3 Star Umrah Package 2023"*, *"Hajj Package 2023"*) with mismatched copy (*"4 days in Dubai — Dar Al Eiman Al Sud Hotel"*, *"3 days in Sharjah — Al Eiman Nour"*). Zero live inventory is exposed publicly — all live fares sit behind `/login`.
  3. **Broken Static Links (`#53`–`#54`)**: Navbar/breadcrumb links retain `/contact.html`, `/index.html`, and `/assets/css/slick-theme.html`.
  4. **Missing SEO Discovery Files (`#46`–`#47`)**: Both `/robots.txt` and `/sitemap.xml` return `HTTP 404` (`6,603 B`).
- **Verified Corporate Metadata on `skypass.pk`**:
  - **Legal Entity (from ticketing banks)**: `SKY PASS TRAVEL AND TOURS PVT LTD`
  - **Address**: `Office No.3, Mezzanine Floor, Plot No, Rehman Plaza, 75 East Fazal-e-Haq Road, Block G, G-7/3 Blue Area, Islamabad, Islamabad Capital Territory`
  - **Phone**: `051-8489184` · **Emails**: `info@skypass.pk`, `groups@skypass.pk`

---

## 3. `www.skypassair.com` Forensic Disambiguation (`5` Live + `7` Static)

Five calm, strictly read-only `GET` requests (`minGapSec = 7.59s`, zero login attempts) proved beyond doubt that `www.skypassair.com` is an **unrelated agency** sharing only a similar brand name:

| Forensic Axis | `skypass.pk` (Audited Primary Portal) | `www.skypassair.com` (Separate Entity) |
| :--- | :--- | :--- |
| **Brand / Legal Name** | `Skypass Travel & Tours` (`SKY PASS TRAVEL AND TOURS PVT LTD`) | `Skypass Air Travels` |
| **City & Office Address** | Blue Area, G-7/3, **Islamabad** (Rehman Plaza, 75 East Fazal-e-Haq Rd) | **Batkhela**, Malakand, **Khyber Pakhtunkhwa** (`Shop #: 114, 115 Burj Al Azeem Plaza`) |
| **Phone & Email** | `051-8489184` · `info@skypass.pk` / `groups@skypass.pk` | `0932-411653` · `bookings@skypassair.com` |
| **Software Vendor** | Custom Laravel + AndTour/GoTrip themes | **Cubix Solution** (`https://thecubixsolutions.com/`, same developer footprint as other Hostinger B2B Laravel portals) |
| **Hosting & Edge** | **Sucuri/Cloudproxy** (`x-sucuri-id: 18012`) | **Hostinger HCDN** (`server: hcdn`, `panel: hpanel`, `PHP/8.3.38`) |
| **Session Cookie** | `skypass_travel_tours_session` (**NO `Secure` flag**) | `b2_session` (**HAS `Secure` flag**) |
| **Agent Auth Routes** | `/login`, `/register`, `/forgot-password` | `/Agent/login`, `/Agent/register`, `/Agent/forgot-password` |
| **Cross-References** | `0` mentions of `skypassair.com` or Batkhela | `0` mentions of `skypass.pk` or Islamabad |

- **Template Quirks Noted on `www.skypassair.com`**:
  - Unescaped Blade syntax leaks verbatim into header phone links across all 3 pages: `href="callto:+{){ \App\Helpers\SiteHelper::website("`.
  - `#landingApiResult` / `#landingLoaderWrapper` (*"Loading Available Groups"*) is a static placeholder on `/` with no inline XHR call in `home.html` (handled inside external `/public/front/assets/js/script.js` if active, not fetched).
  - Footer typos observed verbatim: `"Visa Assisatance"`, `"Visa Assisatnce"`, `"tell:+0932-411653"`.
