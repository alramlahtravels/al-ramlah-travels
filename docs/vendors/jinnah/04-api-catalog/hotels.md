# 04C — Hotels API (`GET /api/v1/hotels` & `GET /api/v1/hotels/:slug`)

## 1. `GET /api/v1/hotels`

- **Response shape**: **Raw JSON array** (`Array<HotelDetail>`, NOT wrapped in `{ items: [...] }`) containing **19** hotel objects (`12,159` bytes).
- **Caching**: `cache-control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`, `ratelimit-limit: 300`.
- **Active vs Inactive**: Out of 19 API hotels, **16** have active packages (`packageCount > 0`, `fromPrice != null`) and **3** Makkah hotels have `packageCount: 0, fromPrice: null` (`makkah-hotel-number-one-3`, `makkah-hotel-number-one-3-maysan-fiddi`, `makkah-maysan-fiddi-hotel-number-one-3`).
- **Sparse Enrichment Finding**: Across **all 19** live API hotels on `2026-12-21`:
  - `starRating`: **`null`** on 19/19 hotels (which is why `/api/v1/filters` reports `minStars: 3+/4+/5+ -> 0`)
  - `description`: **`null`** on 19/19 hotels
  - `amenities`: **`[]`** on 19/19 hotels
  - `latitude` / `longitude`: **`null`** on 19/19 hotels (map links fall back to Google Maps text search query!)
  - `staffImages`: **`false`** on 19/19 hotels (meaning API returns upstream `fullumrahpackage.com` single-photo URLs; multi-photo galleries on `/hotels` are actually bundled statically on the Next.js frontend under `/hotel-photos/<key>/<hash>.webp` and `/hotel-photos-own/<key>/*.webp`!)

---

## 2. `GET /api/v1/hotels/:slug`

Called lazily on the frontend when a user clicks a hotel name inside `/group-packages` or `/hotels` (`hotels_page-*.js` and `group-packages_page-*.js`).

### Live Response Example (`GET /api/v1/hotels/makkah-mira-shaeb`, `HTTP 200`, 623 bytes)
```json
{
  "slug": "makkah-mira-shaeb",
  "name": "Mira Shaeb",
  "city": "MAKKAH",
  "orSimilar": true,
  "distanceMeters": 450,
  "hasShuttle": false,
  "starRating": null,
  "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/MIRA%20SHAEB%20OR%20SIMILAR/20260511121304096_imgi_49_335ce337.jpg",
  "staffImages": false,
  "photoFolder": "MIRA SHAEB OR SIMILAR",
  "description": null,
  "amenities": [],
  "latitude": null,
  "longitude": null,
  "images": [
    {
      "url": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/MIRA%20SHAEB%20OR%20SIMILAR/20260511121304096_imgi_49_335ce337.jpg",
      "alt": "Mira Shaeb"
    }
  ],
  "packageCount": 820,
  "fromPrice": 251999
}
```

### Live Response Example (`GET /api/v1/hotels/madinah-retaj-al-madina`, `HTTP 200`, 645 bytes)
```json
{
  "slug": "madinah-retaj-al-madina",
  "name": "Retaj Al Madina",
  "city": "MADINAH",
  "orSimilar": true,
  "distanceMeters": 1200,
  "hasShuttle": true,
  "starRating": null,
  "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/RETAJ%20AL%20MADINA%20OR%20SIMILAR/20260511203329139_554827241.jpg",
  "staffImages": false,
  "photoFolder": "RETAJ AL MADINA OR SIMILAR",
  "description": null,
  "amenities": [],
  "latitude": null,
  "longitude": null,
  "images": [
    {
      "url": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/RETAJ%20AL%20MADINA%20OR%20SIMILAR/20260511203329139_554827241.jpg",
      "alt": "Retaj Al Madina"
    }
  ],
  "packageCount": 245,
  "fromPrice": 225099
}
```

### Live Response Example 3 (`GET /api/v1/hotels/makkah-land-premium-lolo-tauheed`, `HTTP 200`, 566 bytes — Has Jinnah-Own Photos on Frontend, Still `staffImages: false` on API!)
```json
{
  "slug": "makkah-land-premium-lolo-tauheed",
  "name": "Land Premium / Lolo Tauheed",
  "city": "MAKKAH",
  "orSimilar": true,
  "distanceMeters": 1100,
  "hasShuttle": true,
  "starRating": null,
  "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/CRM/img/makkah.png",
  "staffImages": false,
  "photoFolder": "LAND PREMIUM / LOLO TAUHEED OR SIMILAR",
  "description": null,
  "amenities": [],
  "latitude": null,
  "longitude": null,
  "images": [
    {
      "url": "https://fullumrahpackage.com/api/public/fup/v1/static/CRM/img/makkah.png",
      "alt": "Land Premium / Lolo Tauheed"
    }
  ],
  "packageCount": 56,
  "fromPrice": 246299
}
```

### Live Response Example 4 (`GET /api/v1/hotels/madinah-abraj-tabah-silver`, `HTTP 200`, 681 bytes — Closest Walkable Madinah Hotel `200 m`)
```json
{
  "slug": "madinah-abraj-tabah-silver",
  "name": "Abraj Tabah Silver",
  "city": "MADINAH",
  "orSimilar": true,
  "distanceMeters": 200,
  "hasShuttle": false,
  "starRating": null,
  "imageUrl": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/ABRAJ%20TABAH%20SILVER%20OR%20SIMILAR/20260709022527333_unnamed%20%2810%29.jpg",
  "staffImages": false,
  "photoFolder": "ABRAJ TABAH SILVER OR SIMILAR",
  "description": null,
  "amenities": [],
  "latitude": null,
  "longitude": null,
  "images": [
    {
      "url": "https://fullumrahpackage.com/api/public/fup/v1/static/HotelGallery/ABRAJ%20TABAH%20SILVER%20OR%20SIMILAR/20260709022527333_unnamed%20%2810%29.jpg",
      "alt": "Abraj Tabah Silver"
    }
  ],
  "packageCount": 410,
  "fromPrice": 296999
}
```

---

## 3. Exact Set-Theoretic Reconciliation: `19` API Hotels vs `21` Local Bundled Galleries vs `25` `/hotels` UI Cards

Decompiling module `8620` inside `chunks/9153-e65d35709d7fe08d.js` alongside the `/hotels` RSC payload reveals **two distinct build-time JSON photo manifests** compiled directly into the Next.js bundle:

1. **`i.oW` (`20` FUP-scraped WebP folders under `/hotel-photos/<slug>/<hash>.webp`)**:
   - `316` image entries across `20` folders (note: `retaj-al-madina` duplicates its `29` unique hashes twice = `58` entries!).
2. **`s.o` (`1` Jinnah-own staff WebP folder under `/hotel-photos-own/land-premium-lolo-tauheed/*.webp`)**:
   - `5` authentic staff photos with curated human `alt` descriptions (`entrance`, `reception`, `lobby-and-lifts`, `triple-room`, `dining-hall`), overriding the generic `makkah.png` API placeholder on the Next.js frontend even though the backend API still reports `staffImages: false`!

### Inclusion-Exclusion Formula (`|API (19) ∪ LocalManifest (21)| = 19 + 21 - 15 = 25`)
The `/hotels` Server Component normalizes `photoFolder` (`folder.replace(/\s+/g, " ").trim().toUpperCase()`) to join `GET /api/v1/hotels` (`19` rows) with `i.oW ∪ s.o` (`21` local folders):
- **`15` Matched (`API ∩ LocalManifest`)**: `7` Makkah (`mira-shaeb`, `mather-al-jiwar`, `mukaram-hijra`, `fundaq-haris-mohad-ba-haris`, `zad-al-bait`, `hotel-number-one-3`, plus `land-premium-lolo-tauheed` via `s.o`) + `8` Madinah (`abraj-tabah-silver`, `shaza-zafrani`, `diyar-al-aws`, `mahad-al-madina-2`, `shaza-aman`, `shaza-munawra`, `shaza-hijra`, `retaj-al-madina`).
- **`4` API-Only (`API \ LocalManifest`)**: All in Makkah — `makkah-maysan-fiddi` (`1` `makkah.png`), `makkah-hadaya-kubra` (`1` `makkah.png`), `makkah-maysan-fiddi-hotel-number-one-3` (`1` `makkah.png`, `0` pkgs), and `makkah-hotel-number-one-3-maysan-fiddi` (`0` photos, `imageUrl: null`, `0` pkgs).
- **`6` Local-Manifest-Only (`LocalManifest \ API`, `hotel: null` in RSC)**:
  - Makkah (`2`): `mather-al-jiwar-41` (`14` photos — from FUP folder typo `"MATHER AL JIWAR OR SIMILAR41"`!), `nazeel-al-mashaer-land-premium` (`9` photos).
  - Madinah (`2`): `arjawan-madina` (`7` photos), `shaza-aman-shaza-barka` (`19` photos).
  - Unclassified `"More hotels"` (`city: null`, `2`): `hiba-hijra-6` (`8` photos), `hiba-hijra-6-bhright-hotel` (`8` photos).
- **Upstream FUP Hotel Count (`23`)**: `fullumrahpackage.com/api/meta` reports `counts.hotels: 23` (`HotelsPictures.aspx`), which equals the `20` scraped `i.oW` folders + `3` newer/unscraped FUP gallery folders.
- **Important Upstream Path Quirk**: While 17 API hotels use `https://fullumrahpackage.com/api/public/fup/v1/static/...`, `makkah-hotel-number-one-3` uses a legacy unprefixed path (`https://fullumrahpackage.com/HotelGallery/HOTEL%20NUMBER%20ONE%203/...`), and `makkah-hotel-number-one-3-maysan-fiddi` has `imageUrl: null, images: []`.
