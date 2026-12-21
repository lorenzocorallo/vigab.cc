import { describe, expect, it } from "vitest"
import { AnalyticsService } from "./analytics-service"
import { BioService } from "./bio-service"
import { isVisit } from "./request-ip"
import { resetDatabase } from "./test-postgres"
import { buildVcard } from "./vcard"

describe("bio extras", () => {
  it("counts views and unique visitors per day, and stores the vcard", async () => {
    const pool = await resetDatabase()
    const bio = new BioService({ pool })
    const analytics = new AnalyticsService({ pool, secret: "test" })
    const vcard = { email: "a@b.it", phone: "", organization: "", title: "" }
    const page = await bio.upsertRootBioPage({ display_name: "A", vcard })
    expect((await bio.getRootBioPage())?.page.vcard).toEqual(vcard)

    const at = new Date("2026-05-10T12:00:00Z")
    for (const ip of ["1.1.1.1", "1.1.1.1", "2.2.2.2"]) {
      await analytics.recordBioViewSafely({
        pageId: page.id,
        ip,
        userAgent: "Firefox",
        at,
      })
    }
    expect(await analytics.getBioStats(30, at)).toEqual({
      views: 3,
      unique_views: 2,
      direct_clicks: 0,
      clicks: 0,
    })
  })

  it("ignores prefetches and preview crawlers", () => {
    const visit = (headers: Record<string, string>) =>
      isVisit(new Headers(headers))
    expect(visit({ "user-agent": "Mozilla/5.0 Firefox" })).toBe(true)
    expect(visit({ "user-agent": "WhatsApp/2.0" })).toBe(false)
    expect(visit({ "user-agent": "Firefox", "sec-purpose": "prefetch" })).toBe(
      false
    )
  })

  it("escapes vcard values and leaves out empty fields", () => {
    const card = buildVcard("Ada; L", "https://x.it", {
      email: "",
      phone: "",
      organization: "A, B\nC",
      title: "",
    })
    expect(card).toContain("FN:Ada\\; L\r\n")
    expect(card).toContain("ORG:A\\, B\\nC\r\n")
    expect(card).not.toContain("EMAIL")
  })
})
