import { describe, expect, it } from "vitest"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { addDays, chainItineraryDates } from "@/lib/domain/date-chaining"
import { calculateVisaTierAndCost } from "@/lib/domain/visa-calc"

describe("Timezone & Boundary Determinism Across PKT, KSA & UTC (T-093)", () => {
  const standardVisaTiers = {
    shortTermPricePkr: 42500,
    longTermPricePkr: 68000,
  }

  it("evaluates KSA visa duration boundaries deterministically at UTC/KSA/PKT midnight transitions", () => {
    // Exact 30-day inclusive stay -> short_term
    const day30 = calculateVisaTierAndCost(
      "2026-11-01",
      "2026-11-30",
      2,
      standardVisaTiers
    )
    expect(day30.totalKsaDays).toBe(30)
    expect(day30.tier).toBe("short_term")
    expect(day30.totalVisaCostPkr).toBe(85000)

    // Exact 31-day inclusive stay -> long_term
    const day31 = calculateVisaTierAndCost(
      "2026-11-01",
      "2026-12-01",
      2,
      standardVisaTiers
    )
    expect(day31.totalKsaDays).toBe(31)
    expect(day31.tier).toBe("long_term")
    expect(day31.totalVisaCostPkr).toBe(136000)

    // Year-end leap/non-leap boundary chaining
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29")
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01")

    const chained = chainItineraryDates("makkah_madinah", "2026-12-28", [
      { city: "makkah", nights: 5 },
      { city: "madinah", nights: 4 },
    ])
    expect(chained.entryAirport).toBe("JED")
    expect(chained.chainedStays[0]?.checkOutDate).toBe("2027-01-02")
    expect(chained.chainedStays[1]?.checkInDate).toBe("2027-01-02")
    expect(chained.finalDepartureDate).toBe("2027-01-06")
  })

  it("enforces Askari 10, Lahore Cantt canonical brand NAP across company defaults (OD-10)", () => {
    expect(DEFAULT_COMPANY_INFO.officeAddress).toContain("Askari 10")
    expect(DEFAULT_COMPANY_INFO.officeAddress).toContain("Airport Road, Lahore Cantt")
    expect(DEFAULT_COMPANY_INFO.officeAddress).not.toMatch(/DHA|Rawalpindi|Chaklala/i)
    expect(DEFAULT_COMPANY_INFO.ibanVerified).toBe(false)
  })
})
