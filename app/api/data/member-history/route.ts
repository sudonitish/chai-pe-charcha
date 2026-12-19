import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRequestRateLimit, getClientIp } from "@/lib/requestRateLimit"
import { buildMemberHistory } from "@/lib/memberHistory"

// Shared, non-per-user data — cached by the fetch caller via `next.tags`
// (same as the other /api/data routes). Same info already visible on Overview,
// so no new exposure. Explicit selects only — never touch `pin`.
export async function GET(req: NextRequest) {
  const ip = await getClientIp()
  const limit = await checkRequestRateLimit(`data-member-history:${ip}`)
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds ?? 60) } }
    )
  }

  const memberId = req.nextUrl.searchParams.get("memberId") ?? ""
  const year = parseInt(req.nextUrl.searchParams.get("year") ?? "", 10)
  const month = parseInt(req.nextUrl.searchParams.get("month") ?? "", 10)
  if (!memberId || !year || !month || month < 1 || month > 12) {
    return NextResponse.json({ error: "Missing or bad memberId/year/month" }, { status: 400 })
  }

  const member = await prisma.member.findUnique({ where: { id: memberId }, select: { id: true, name: true } })
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 })

  const [made, drank, adjustments] = await Promise.all([
    prisma.session.findMany({
      where: { madeById: memberId, invalidatedAt: null },
      select: { madeAt: true, _count: { select: { drinks: true } } },
    }),
    prisma.drink.findMany({
      where: { memberId, session: { invalidatedAt: null } },
      select: { session: { select: { madeAt: true } } },
    }),
    prisma.debtAdjustment.findMany({ where: { memberId }, select: { createdAt: true, delta: true } }),
  ])

  const history = buildMemberHistory({
    year,
    month,
    made: made.map((s) => ({ at: s.madeAt, cups: s._count.drinks })),
    drank: drank.map((d) => ({ at: d.session.madeAt })),
    adjustments: adjustments.map((a) => ({ at: a.createdAt, delta: a.delta })),
  })

  return NextResponse.json({ member, ...history })
}
