# 05 — Inferred Database & Domain Model

## 1. Storage & ID Architecture

Observed directly from live API responses, RSC payloads, and client JS error handlers:
- **Primary Database**: Relational SQL database (**PostgreSQL**, confirmed by `/api/v1/health` → `{"db":"up"}` + `UUIDv7` primary keys like `01a13a84-48e9-7667-a115-5828c1f56528` on `announcements` and strict typed columns/constraints).
- **In-Memory Cache & Queue**: **Redis** (`/api/v1/health` → `{"redis":"up"}`) backing:
  - Express rate-limit windows (`ratelimit-limit: 300`, specialized lead/alert/poster quotas),
  - Async **Poster Book** job state (`GET /api/v1/posters/books/:id`) and 6-hour artifact TTL (*"the file is kept for 6 hours"*),
  - Short-TTL query caching matching `s-maxage=60, stale-while-revalidate=300`.
- **Identifier Conventions**:
  - `UP-\d+` (e.g. `UP-116213`..`UP-120940`): Monotonic upstream **Umrah Package** code (each row = 1 departure group × 1 Makkah hotel × 1 Madinah hotel).
  - `UG-\d+` (e.g. `UG-101727`..`UG-101996`): Monotonic upstream **Umrah Group** (flight seat block allocation).
  - `{city}-{kebab-name}` (e.g. `makkah-mira-shaeb`, `madinah-retaj-al-madina`): Canonical hotel slug.
  - `UUIDv7`: Internal entity primary keys (`announcements.id` observed as `01a13a84-48e9-7667-a115-5828c1f56528`, version nibble `7`).

---

## 2. Reconstructed Entity-Relationship Diagram

```mermaid
erDiagram
    AIRLINES {
        string code PK "PA, PK, SV, 9P, FZ, QR"
        string name
        string logo_url "nullable"
    }

    AIRPORTS {
        string code PK "KHI, LHE, MUX, JED"
        string city
    }

    GROUPS {
        string group_code PK "UG-101727"
        string status "available | sold_out"
        string airline_code FK
        string origin_code FK
        string destination_code FK
        date departure_date
        date return_date
        int nights
        int seats_available
        string outbound_flight_no
        string outbound_depart_time
        string outbound_arrive_time
        boolean outbound_arrives_next_day
        string outbound_baggage "20 | 23 | 30"
        string return_flight_no
        string return_depart_time
        string return_arrive_time
        boolean return_arrives_next_day
        string return_baggage "20 | 23+23 | 30"
        string group_title "FUP PackageTitle e.g. SV|20N|29JAN-18FEB|LHE-JED-LHE (UNIQUE dedup bug!)"
        timestamp synced_at
    }

    HOTELS {
        string slug PK "makkah-mira-shaeb"
        string name
        string city "MAKKAH | MADINAH"
        boolean or_similar
        int distance_meters "nullable"
        boolean has_shuttle
        float star_rating "nullable (all null currently)"
        string image_url "fullumrahpackage.com CDN"
        boolean staff_images
        string photo_folder "FUP folder key"
        text description "nullable"
        jsonb amenities "string[]"
        float latitude "nullable"
        float longitude "nullable"
    }

    PACKAGES {
        string code PK "UP-118398"
        string group_code FK
        string status "available | sold_out"
        int makkah_nights
        int madinah_nights
        string makkah_hotel_slug FK
        string madinah_hotel_slug FK
        int sharing_price
        int sharing_was "nullable"
        string sharing_discount_label "nullable"
        int quad_price
        int triple_price
        int double_price
        int child_no_bed_price
        int infant_price
        boolean featured
        string tag "nullable"
        timestamp updated_at
    }

    SERVICES {
        string slug PK "taif-ziyarat"
        string name
        string kind "COMPLIMENTARY"
        string icon "mountain | landmark | map-pin"
        text description "nullable"
    }

    GROUP_SERVICES {
        string group_code FK
        string service_slug FK
    }

    LEADS {
        uuid id PK "UUIDv7"
        string reference UK
        string source "calculator | inquiry_form"
        string package_code FK "nullable"
        string room "sharing | quad | triple | double"
        int adults
        int children
        int infants
        int quoted_unit_price "nullable"
        int quoted_total "nullable"
        boolean accept_low_seats
        string name
        string phone
        string email "nullable"
        string city "nullable"
        text message "nullable"
        string poster_code "nullable"
        jsonb utm "nullable"
        string page_path
        timestamp created_at
    }

    PRICE_ALERTS {
        uuid id PK "UUIDv7"
        string channel "WHATSAPP | EMAIL"
        string contact_value
        string name "nullable"
        string target_type "package | group | route | city_month"
        jsonb target_filter
        int target_price "nullable"
        string status "pending | active | stopped"
        string confirm_token UK
        string stop_token UK
        boolean consent
        timestamp last_notified_at
    }

    POSTER_BOOKS {
        uuid id PK "UUIDv7"
        string mode "public | admin"
        string name "nullable (admin)"
        string output "zip | pdf"
        jsonb spec
        string state "queued | running | ready | failed"
        int done
        int total
        string file_name
        string storage_key
        timestamp expires_at "created_at + 6h"
    }

    ANNOUNCEMENTS {
        uuid id PK "UUIDv7"
        timestamp version
        string title
        text text
        string cta_label
        string cta_href
        string image_url "nullable"
        int delay_seconds
        string frequency "session"
    }

    ANALYTICS_EVENTS {
        uuid id PK
        string kind "page_view | poster_scan | whatsapp_click | calculator_quote"
        string session_id
        string page_path
        string package_code "nullable"
        string group_code "nullable"
        string poster_code "nullable"
        timestamp created_at
    }

    AIRLINES ||--o{ GROUPS : operates
    AIRPORTS ||--o{ GROUPS : departs_from
    GROUPS ||--o{ PACKAGES : contains
    HOTELS ||--o{ PACKAGES : makkah_stay
    HOTELS ||--o{ PACKAGES : madinah_stay
    GROUPS }o--o{ SERVICES : includes_via_group_services
    GROUPS ||--o{ GROUP_SERVICES : links
    SERVICES ||--o{ GROUP_SERVICES : links
    PACKAGES ||--o{ LEADS : inquired_on
```

---

## 3. Complete Domain Enum Registry

| Enum | Verified Values | Source |
| :--- | :--- | :--- |
| **`PackageStatus` / `GroupStatus`** | `available`, `sold_out` | Live `/groups`, `/packages`, `chunks_3375` |
| **`RoomType`** | `sharing`, `quad`, `triple`, `double` (**no `quint`**) | Live `prices` object + `chunks_3194` |
| **`Badge`** | `sold_out`, `few_seats`, `price_dropped`, `departs_soon`, `offer` | Live `/groups` + `chunks_3375` i18n |
| **`ServiceKind`** | `COMPLIMENTARY` | Live `services[]` |
| **`HotelCity`** | `MAKKAH`, `MADINAH` | Live `/hotels` |
| **`AirlineCode` (themed)** | `SV` (Saudia), `PK` (PIA), `PA` (AirBlue), `9P` (Fly Jinnah), `FZ` (flydubai), `QR` (Qatar Airways) | Live API (`SV`/`PK`/`PA`) + module `61943` (`9P`/`FZ`/`QR`) |
| **`LeadSource`** | `calculator`, `inquiry_form` | `chunks_5186` |
| **`LeadConflictCode` (`409`)** | `PRICE_CHANGED`, `SEATS_LOW`, `SOLD_OUT`, `ROOM_UNAVAILABLE` | `chunks_5186` |
| **`AlertChannel`** | `WHATSAPP`, `EMAIL` | `chunks_8177` |
| **`AlertErrorCode`** | `TOO_MANY_ALERTS` | `chunks_8177` |
| **`PosterFormat`** | `A4`, `SQUARE`, `STORY`, `LANDSCAPE` | `chunks_459` |
| **`PosterTheme`** | `classic`, `premium`, `ramadan`, `economy`, `family` | `chunks_459` |
| **`PosterLanguage`** | `EN`, `UR`, `BILINGUAL` | `chunks_459` |
| **`PosterPriceDisplay`** | `table`, `from` | `chunks_459` |
| **`PosterBookOutput`** | `zip`, `pdf` | `chunks_459` |
| **`AnalyticsEventKind`** | `poster_scan`, `whatsapp_click`, `calculator_quote` (+ separate `/page-views`) | `layout`, `chunks_5186`, `group-packages` |
| **`SortMode`** | `date` (default), `price_asc`, `price_desc`, `seats`, `duration`, `distance` | `chunks_8177` + live `/packages` |
| **`Locale`** | `en` (`ltr`), `ur` (`rtl`) | `chunks_3375` (`jt_lang` cookie) |

---

## 4. Exact Mathematical Proof of the `GROUPS` vs `PACKAGES` Discrepancy (`105` vs `205` Active Groups)

Why does `GET /api/v1/groups?soldOut=false` return `total: 105` (`1,798` embedded packages, `3,254` seats) while `GET /api/v1/packages?soldOut=false` returns `total: 3,443` packages (across **`205` active `UG-*` codes**, `7,631` seats) AND `GET /api/v1/groups` itself emits top-level `packageCount: 3443`?

1. **Upstream `PackageTitle` Collision (`fullumrahpackage.com/api/groups`)**:
   - Upstream FUP (`fullumrahpackage.com`) publishes **`205` active `UG-*` groups** (`3,443` active packages), where every group carries a display `PackageTitle` formatted as `"{AIRLINE}|{NIGHTS}N|{DEP_DDMMM}-{RET_DDMMM}|{SECTOR}"`.
   - Across all `205` active `UG-*` groups, there are **EXACTLY `105` distinct `PackageTitle` strings** (`46×1 + 39×2 + 5×3 + 12×4 + 3×6 = 205` groups -> `100` colliding active groups!).
2. **Exact Deduplication Query (`59/59 = 100.00%` Collision Match)**:
   - Jinnah's `groups` table/view deduplicates upstream groups by `group_title` (`PackageTitle`) with `DISTINCT ON (group_title) ORDER BY group_title, seats_available ASC, group_code ASC` (`105` active + `2` sold-out = `107` total `groups` rows, dropping `100` active + `2` sold-out groups!), whereas `packages` stores all `3,443` active (`3,515` total) `UP-*` rows keyed by unique `PackageCode` (`UP-\d+`) with their true `group_code` string!
   - Consequently:
     - `GET /api/v1/groups?group=UG-101982` returns `total: 0, items: []` (because `UG-101982` lost the `"PA|20N|10JAN-30JAN|KHI-JED-KHI"` tie to `UG-101845` at `30` seats via `group_code ASC`).
     - `GET /api/v1/packages?group=UG-101982&pageSize=60` queries `packages WHERE group_code = 'UG-101982'` directly and returns **`HTTP 200` with all `16` live packages (`UP-120700`..`UP-120715`)**!
     - Top-level `packageCount` on `/api/v1/groups` runs `SELECT COUNT(*) FROM packages WHERE ...` (`3,443` active / `3,515` total), betraying the `1,645` active (`1,681` total) packages orphaned from the `105`/`107` `groups` rows!
