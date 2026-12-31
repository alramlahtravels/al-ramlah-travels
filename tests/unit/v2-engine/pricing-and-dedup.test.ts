// covers: AC-3
import { describe, expect, it } from "vitest"
import {
  computeGroupTicketPricing,
  computeLiveGdsOfferPricing,
  computePackageOptionPricing,
  getSupplyRoleForVertical,
  resolveFlightGroupWinners,
  resolveGroupTicketWinners,
  resolveUpstreamDirectAdapter,
} from "@/lib/v2-engine"

const NOW_MS = Date.UTC(2026, 11, 30, 10, 0, 0)

describe("pricing-commission & dedup-failover (AC-3)", () => {
  describe("vendor policy & SAER portal hash map", () => {
    it("maps all 5 solved SAER portal hashes + ecrm + tenant_c cleanly", () => {
      expect(
        resolveUpstreamDirectAdapter("portal_6a64a79de34569f29b78f454_999")
      ).toBe("travelnetwork_mcp")
      expect(
        resolveUpstreamDirectAdapter("portal_6a47f3cfcb7e30814815e0c8_123")
      ).toBe("skypass_mcp")
      expect(
        resolveUpstreamDirectAdapter("portal_6a47f347cb7e30814815e0c6_456")
      ).toBe("upsky_mcp")
      expect(
        resolveUpstreamDirectAdapter("portal_6a47f395cb7e30814815e0c7_789")
      ).toBe("alsaboor_mcp")
      expect(
        resolveUpstreamDirectAdapter("portal_6a5f3dd5649a787125d1f92c_321")
      ).toBe("alhaider_mcp")
      expect(resolveUpstreamDirectAdapter("ecrm")).toBe("rahimia_mcp")
      expect(resolveUpstreamDirectAdapter("tenant_c")).toBe("mct_mcp")
      expect(
        resolveUpstreamDirectAdapter("portal_6a47f417cb7e30814815e0c9")
      ).toBeNull()
    })

    it("enforces per-vertical supply roles (P-35, D-14, D-18, D-19)", () => {
      expect(getSupplyRoleForVertical("saer_mcp", "packages_land_only")).toBe(
        "direct"
      )
      expect(getSupplyRoleForVertical("saer_mcp", "hotel_rates")).toBe("direct")
      expect(getSupplyRoleForVertical("saer_mcp", "group_tickets")).toBe(
        "consolidator"
      )
      expect(getSupplyRoleForVertical("saer_mcp", "packages_with_flight")).toBe(
        "reseller"
      )
      expect(getSupplyRoleForVertical("tfc_mcp", "packages_with_flight")).toBe(
        "none"
      )
      expect(getSupplyRoleForVertical("tfc_mcp", "live_gds")).toBe("direct")
      expect(getSupplyRoleForVertical("jinnah_mcp", "group_tickets")).toBe(
        "none"
      )
      expect(getSupplyRoleForVertical("skypass_mcp", "packages_with_flight")).toBe(
        "none"
      )
      expect(getSupplyRoleForVertical("mct_mcp", "packages_with_flight")).toBe(
        "direct"
      )
      expect(getSupplyRoleForVertical("amaarshoaib_mcp", "live_gds")).toBe(
        "none"
      )
    })
  })

  describe("commission & retail pricing math", () => {
    it("deducts UpSky -22k ONLY when comTypeFlag === 1 (P-07)", () => {
      const netTab = computePackageOptionPricing({
        adapter: "upsky_mcp",
        comTypeFlag: 0,
        rawSharingPkr: 240_400,
        rawQuintPkr: null,
        rawQuadPkr: 250_000,
        rawTriplePkr: 265_000,
        rawDoublePkr: 295_000,
        rawCwbPkr: 0,
        rawInfantPkr: 72_000,
        nowMs: NOW_MS,
      })
      expect(netTab.commissionDeductionPkr).toBe(0)
      expect(netTab.netSharingPkr).toBe(240_400)
      expect(netTab.sharingPkr).toBe(260_400) // +20k default markup
      expect(netTab.netQuintPkr).toBeNull()
      expect(netTab.quintPkr).toBeNull()
      expect(netTab.netCwbPkr).toBe(0)
      expect(netTab.cwbPkr).toBe(0)

      const commTab = computePackageOptionPricing({
        adapter: "upsky_mcp",
        comTypeFlag: 1,
        rawSharingPkr: 275_800,
        rawQuintPkr: null,
        rawQuadPkr: 290_000,
        rawTriplePkr: 310_000,
        rawDoublePkr: 350_000,
        rawCwbPkr: null,
        rawInfantPkr: 72_000,
        nowMs: NOW_MS,
      })
      expect(commTab.commissionDeductionPkr).toBe(22_000)
      expect(commTab.netSharingPkr).toBe(253_800)
      expect(commTab.sharingPkr).toBe(273_800)
    })

    it("deducts exact vendor commissions for TN (-30k/0 CWB), KPT/Rahimia (-25k), Jinnah (-20k), and SAER (0, P-34)", () => {
      const tn = computePackageOptionPricing({
        adapter: "travelnetwork_mcp",
        rawSharingPkr: 280_000,
        rawQuintPkr: null,
        rawQuadPkr: 290_000,
        rawTriplePkr: null,
        rawDoublePkr: null,
        rawCwbPkr: 205_000,
        rawInfantPkr: 75_000,
        nowMs: NOW_MS,
      })
      expect(tn.netSharingPkr).toBe(250_000)
      expect(tn.netCwbPkr).toBe(205_000) // 0 comm on TN CWB!
      expect(tn.netInfantPkr).toBe(75_000)

      for (const adapter of ["kpt_mcp", "rahimia_mcp"] as const) {
        const res = computePackageOptionPricing({
          adapter,
          rawSharingPkr: 270_000,
          rawQuintPkr: null,
          rawQuadPkr: null,
          rawTriplePkr: null,
          rawDoublePkr: null,
          rawCwbPkr: null,
          rawInfantPkr: null,
          nowMs: NOW_MS,
        })
        expect(res.netSharingPkr).toBe(245_000)
      }

      const jinnah = computePackageOptionPricing({
        adapter: "jinnah_mcp",
        rawSharingPkr: 225_099,
        rawQuintPkr: null,
        rawQuadPkr: null,
        rawTriplePkr: null,
        rawDoublePkr: null,
        rawCwbPkr: 190_000,
        rawInfantPkr: 75_000,
        nowMs: NOW_MS,
      })
      expect(jinnah.netSharingPkr).toBe(205_099)

      const saer = computePackageOptionPricing({
        adapter: "saer_mcp",
        rawSharingPkr: 260_000.6,
        rawQuintPkr: null,
        rawQuadPkr: null,
        rawTriplePkr: null,
        rawDoublePkr: null,
        rawCwbPkr: 69_025,
        rawInfantPkr: 42_230,
        nowMs: NOW_MS,
      })
      expect(saer.commissionDeductionPkr).toBe(0)
      expect(saer.netSharingPkr).toBe(260_001)
    })

    it("supports active promoDiscountPkr, lockRetailPrices, percent markup, and D-09 belowMinMargin", () => {
      const promoActive = computePackageOptionPricing({
        adapter: "saer_mcp",
        rawSharingPkr: 250_000,
        rawQuintPkr: null,
        rawQuadPkr: null,
        rawTriplePkr: null,
        rawDoublePkr: null,
        rawCwbPkr: null,
        rawInfantPkr: null,
        customMarkupMode: "percent",
        customMarkupValue: 10, // +25k -> 275k
        promoDiscountPkr: 10_000, // -> 265k (margin 15k)
        promoEndsAt: new Date(NOW_MS + 3_600_000),
        minMarginPkr: 18_000,
        nowMs: NOW_MS,
      })
      expect(promoActive.promoApplied).toBe(true)
      expect(promoActive.sharingPkr).toBe(265_000)
      expect(promoActive.belowMinMargin).toBe(true)

      const promoExpired = computePackageOptionPricing({
        adapter: "saer_mcp",
        rawSharingPkr: 250_000,
        rawQuintPkr: null,
        rawQuadPkr: null,
        rawTriplePkr: null,
        rawDoublePkr: null,
        rawCwbPkr: null,
        rawInfantPkr: null,
        lockRetailPrices: true,
        existingRetail: {
          sharingPkr: 299_000,
          quintPkr: null,
          quadPkr: null,
          triplePkr: null,
          doublePkr: null,
          cwbPkr: null,
          infantPkr: null,
        },
        promoDiscountPkr: 10_000,
        promoEndsAt: new Date(NOW_MS - 1_000),
        nowMs: NOW_MS,
      })
      expect(promoExpired.promoApplied).toBe(false)
      expect(promoExpired.sharingPkr).toBe(299_000)
    })

    it("computes TN ticket commissions (-3k umrah / -2k other) and clamps child <= adult (P-16)", () => {
      const umrah = computeGroupTicketPricing({
        adapter: "travelnetwork_mcp",
        category: "umrah",
        rawAdultPricePkr: 180_000,
        rawChildPricePkr: 185_000,
        rawInfantPricePkr: 35_000,
        nowMs: NOW_MS,
      })
      expect(umrah.commissionDeductionPkr).toBe(3_000)
      expect(umrah.netAdultPkr).toBe(177_000)
      expect(umrah.netChildPkr).toBe(177_000)
      expect(umrah.adultPricePkr).toBe(181_000)
      expect(umrah.childPricePkr).toBe(181_000)

      const other = computeGroupTicketPricing({
        adapter: "travelnetwork_mcp",
        category: "ksa_one_way",
        rawAdultPricePkr: 90_000,
        rawChildPricePkr: null,
        rawInfantPricePkr: null,
        nowMs: NOW_MS,
      })
      expect(other.commissionDeductionPkr).toBe(2_000)
      expect(other.netAdultPkr).toBe(88_000)
    })

    it("computes TravelsNetwork Live GDS -3% base commission on SV/PK only (D-03)", () => {
      const sv = computeLiveGdsOfferPricing({
        adapter: "travelsnetwork_gds",
        carrierCode: "SV",
        baseFarePkr: 100_000,
        taxesAndFeesPkr: 50_000,
      })
      expect(sv.commissionPercent).toBe(3)
      expect(sv.commissionPkr).toBe(3_000)
      expect(sv.netPayablePkr).toBe(147_000)

      const pkAlreadyNetted = computeLiveGdsOfferPricing({
        adapter: "travelsnetwork_gds",
        carrierCode: "PK",
        baseFarePkr: 100_000,
        taxesAndFeesPkr: 40_000,
        alreadyNetted: true,
      })
      expect(pkAlreadyNetted.commissionPkr).toBe(0)
      expect(pkAlreadyNetted.netPayablePkr).toBe(140_000)

      const ek = computeLiveGdsOfferPricing({
        adapter: "travelsnetwork_gds",
        carrierCode: "EK",
        baseFarePkr: 100_000,
        taxesAndFeesPkr: 60_000,
      })
      expect(ek.commissionPkr).toBe(0)
      expect(ek.netPayablePkr).toBe(160_000)
    })
  })

  describe("E-111 v2 deduplication & hot failover", () => {
    it("enforces Single-Tenant-C governance (MCT beats SkyPass) and direct > consolidator > reseller", () => {
      const res = resolveFlightGroupWinners(
        [
          {
            id: "sky-tc",
            supplierId: "sup-sky",
            adapter: "skypass_mcp",
            canonicalFlightKey: "SV:ISB:JED:2027-01-20:2027-02-09:SV727:SV722:0S",
            status: "open",
            effectiveSellableSeats: 10,
            leadNetPkr: 240_000, // cheaper, yet MUST stay standby behind MCT
            upstreamSource: "tenant_c",
            isTenantC: true,
          },
          {
            id: "mct-tc",
            supplierId: "sup-mct",
            adapter: "mct_mcp",
            canonicalFlightKey: "SV:ISB:JED:2027-01-20:2027-02-09:SV727:SV722:0S",
            status: "open",
            effectiveSellableSeats: 8,
            leadNetPkr: 245_000,
            upstreamSource: "tenant_c",
            isTenantC: true,
          },
        ],
        {},
        NOW_MS
      )
      const winner = res.find((r) => r.visibilityMode === "live")
      const loser = res.find((r) => r.visibilityMode === "backup_standby")
      expect(winner?.id).toBe("mct-tc")
      expect(loser?.id).toBe("sky-tc")
      expect(loser?.suppressedTenantC).toBe(true)
      expect(loser?.dedupWinnerId).toBe("mct-tc")
    })

    it("promotes healthy SAER consolidator via hot failover when direct supplier is sold_out or cooldown > 4h", () => {
      const res = resolveGroupTicketWinners(
        [
          {
            id: "tn-1",
            supplierId: "sup-tn",
            adapter: "travelnetwork_mcp",
            canonicalTicketKey: "SV:LHE:JED:2027-01-20:2027-02-09:SV739:SV734:0S",
            status: "open",
            effectiveSellableSeats: 5,
            leadNetPkr: 175_000,
          },
          {
            id: "saer-1",
            supplierId: "sup-saer",
            adapter: "saer_mcp",
            canonicalTicketKey: "SV:LHE:JED:2027-01-20:2027-02-09:SV739:SV734:0S",
            status: "open",
            effectiveSellableSeats: 5,
            leadNetPkr: 179_000,
          },
          {
            id: "sky-1",
            supplierId: "sup-sky",
            adapter: "skypass_mcp",
            canonicalTicketKey: "SV:LHE:JED:2027-01-20:2027-02-09:SV739:SV734:0S",
            status: "sold_out",
            effectiveSellableSeats: 0,
            leadNetPkr: 174_000,
          },
        ],
        {
          "sup-tn": { cooldownUntilMs: NOW_MS + 5 * 60 * 60_000 }, // >4h cooldown
        },
        NOW_MS
      )

      const winner = res.find((r) => r.visibilityMode === "live")
      expect(winner?.id).toBe("saer-1")
      expect(winner?.supplyRole).toBe("consolidator")
      expect(winner?.promotedViaFailover).toBe(true)
    })
  })
})
