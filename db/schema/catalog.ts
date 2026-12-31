import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"

// ==========================================
// CATALOG ENUM DEFINITIONS
// ==========================================

export const visaTierEnum = pgEnum("visa_tier", ["short_term", "long_term"])

export const cityNameEnum = pgEnum("city_name", ["makkah", "madinah"])

export const hotelAccessTypeEnum = pgEnum("hotel_access_type", [
  "walking",
  "shuttle",
])

export const mealPlanTypeEnum = pgEnum("meal_plan_type", [
  "room_only",
  "breakfast",
  "half_board",
  "full_board",
])

export const roomCategoryEnum = pgEnum("room_category", ["shared", "private"])

export const roomTypeEnum = pgEnum("room_type", [
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
])

export const vehicleCategoryEnum = pgEnum("vehicle_category", [
  "sedan",
  "suv",
  "van",
  "minibus",
  "bus",
  "train",
])

export const vehicleBookingModeEnum = pgEnum("vehicle_booking_mode", [
  "private_only",
  "shared_and_private",
  "shared_only",
])

export const sectorPointTypeEnum = pgEnum("sector_point_type", [
  "airport",
  "hotel",
])

// ==========================================
// FLIGHTS REFERENCE CATALOG
// ==========================================

export const airlines = pgTable(
  "airlines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    iataCode: varchar("iata_code", { length: 3 }).notNull().unique(),
    logoUrl: text("logo_url"),
    isDirectAvailable: boolean("is_direct_available").notNull().default(true),
    isConnectingAvailable: boolean("is_connecting_available")
      .notNull()
      .default(true),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_airline_active").on(table.isActive),
    index("idx_airline_sort").on(table.sortOrder),
  ]
)

export const departureCities = pgTable(
  "departure_cities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cityName: text("city_name").notNull(),
    airportCode: varchar("airport_code", { length: 3 }).notNull().unique(),
    airportName: text("airport_name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_departure_city_active").on(table.isActive),
    index("idx_departure_city_sort").on(table.sortOrder),
  ]
)

// ==========================================
// DYNAMIC HOTELS
// ==========================================

export const hotels = pgTable(
  "hotels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    city: cityNameEnum("city").notNull(),
    canonicalKey: varchar("canonical_key", { length: 160 }).notNull(),
    starRating: integer("star_rating"),
    distanceMeters: integer("distance_meters"),
    distanceLabel: text("distance_label").notNull(),
    accessType: hotelAccessTypeEnum("access_type").notNull(),
    imageUrl: text("imageUrl").notNull(),
    galleryUrls: jsonb("gallery_urls").$type<string[]>().notNull().default([]),
    amenities: jsonb("amenities").$type<string[]>().notNull().default([]),
    allowsSharedRooms: boolean("allows_shared_rooms").notNull().default(true),
    allowsPrivateRooms: boolean("allows_private_rooms").notNull().default(true),
    availableRoomTypes: jsonb("available_room_types")
      .$type<("double" | "triple" | "quad")[]>()
      .notNull()
      .default(["double", "triple", "quad"]),
    offersDining: boolean("offers_dining").notNull().default(true),
    availableMealPlans: jsonb("available_meal_plans")
      .$type<("room_only" | "breakfast" | "half_board" | "full_board")[]>()
      .notNull()
      .default(["room_only", "breakfast", "half_board", "full_board"]),
    locationNotes: text("location_notes"),
    googleMapsUrl: text("google_maps_url"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    isVerified: boolean("is_verified").notNull().default(false),
    isFeatured: boolean("is_featured").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_hotels_city_canonical_key").on(
      table.city,
      table.canonicalKey
    ),
    index("idx_hotel_city").on(table.city),
    index("idx_hotel_rating").on(table.starRating),
    index("idx_hotel_active").on(table.isActive),
    index("idx_hotel_featured").on(table.isFeatured),
    index("idx_hotel_verified_active").on(table.isVerified, table.isActive),
    check(
      "chk_hotels_star_rating",
      sql`(${table.starRating} IS NULL OR ${table.starRating} BETWEEN 1 AND 5) AND (${table.distanceMeters} IS NULL OR ${table.distanceMeters} >= 0)`
    ),
    check(
      "chk_hotels_coordinates",
      sql`(${table.latitude} IS NULL AND ${table.longitude} IS NULL) OR (${table.latitude} IS NOT NULL AND ${table.longitude} IS NOT NULL AND ${table.latitude} BETWEEN -90 AND 90 AND ${table.longitude} BETWEEN -180 AND 180)`
    ),
  ]
)

export type Hotel = typeof hotels.$inferSelect
export type NewHotel = typeof hotels.$inferInsert

// ==========================================
// VEHICLES & TRANSPORT SECTORS
// ==========================================

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: vehicleCategoryEnum("category").notNull(),
    bookingMode: vehicleBookingModeEnum("booking_mode").notNull(),
    seatCapacity: integer("seat_capacity").notNull(),
    luggageCapacity: integer("luggage_capacity").notNull(),
    allowsCustomPickupTime: boolean("allows_custom_pickup_time")
      .notNull()
      .default(false),
    defaultRateSar: integer("default_rate_sar").notNull().default(250),
    ziyaratRateSar: integer("ziyarat_rate_sar").notNull().default(200),
    imageUrl: text("imageUrl"),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_vehicle_category").on(table.category),
    index("idx_vehicle_active").on(table.isActive),
    index("idx_vehicle_sort").on(table.sortOrder),
    check(
      "chk_vehicles_capacity",
      sql`${table.seatCapacity} >= 1 AND ${table.luggageCapacity} >= 0`
    ),
  ]
)

export const transportSectors = pgTable(
  "transport_sectors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    label: text("label").notNull(),
    originCity: text("origin_city").notNull(),
    destinationCity: text("destination_city").notNull(),
    originType: sectorPointTypeEnum("origin_type").notNull(),
    destinationType: sectorPointTypeEnum("destination_type").notNull(),
    supportsTrain: boolean("supports_train").notNull().default(false),
    sharedBusRateSarPerPax: integer("shared_bus_rate_sar_per_pax")
      .notNull()
      .default(20),
    isSharedBusEligible: boolean("is_shared_bus_eligible")
      .notNull()
      .default(false),
    terminalParkingFeeSar: integer("terminal_parking_fee_sar")
      .notNull()
      .default(0),
    approxDistanceKm: integer("approx_distance_km"),
    approxDurationMinutes: integer("approx_duration_minutes"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("idx_sector_active").on(table.isActive)]
)

// ==========================================
// SACRED ZIYARAT SITES
// ==========================================

export const ziyaratPlaces = pgTable(
  "ziyarat_places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    city: cityNameEnum("city").notNull(),
    name: text("name").notNull(),
    arabicName: text("arabic_name").notNull(),
    description: text("description").notNull(),
    imageUrl: text("imageUrl"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("idx_ziyarat_city").on(table.city),
    index("idx_ziyarat_active").on(table.isActive),
  ]
)
