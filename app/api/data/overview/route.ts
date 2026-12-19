import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRequestRateLimit, getClientIp } from "@/lib/requestRateLimit"

export async function GET(req: NextRequest) {
  const ip = await getClientIp()
  const limit = await checkRequestRateLimit(`data-overview:${ip}`)
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds ?? 60) } }
    )
  }

  const year = parseInt(req.nextUrl.searchParams.get("year") ?? "", 10)
  const month = parseInt(req.nextUrl.searchParams.get("month") ?? "", 10)
  if (!year || !month) return NextResponse.json({ error: "Missing year/month" }, { status: 400 })

  const start = new Date(year, month - 1, 1)
  const end = new Date(year, month, 1)

  const [sessions, members, allMade, allDrinks, allAdj, monthAdj] = await Promise.all([
    prisma.session.findMany({
      where: { madeAt: { gte: start, lt: end }, invalidatedAt: null },
      include: {
        maker: { select: { id: true, name: true } },
        logger: { select: { id: true, name: true } },
        drinks: { select: { memberId: true, member: { select: { name: true } } } },
      },
      orderBy: { madeAt: "asc" },
    }),
    prisma.member.findMany({ orderBy: { joinedAt: "asc" }, select: { id: true, name: true, role: true } }),
    // All-time totals (no date bound) so Total always matches the Home queue.
    prisma.session.findMany({
      where: { invalidatedAt: null },
      select: { madeById: true, _count: { select: { drinks: true } } },
    }),
    prisma.drink.groupBy({
      by: ["memberId"],
      where: { session: { invalidatedAt: null } },
      _count: { _all: true },
    }),
    prisma.debtAdjustment.groupBy({ by: ["memberId"], _sum: { delta: true } }),
    prisma.debtAdjustment.groupBy({ by: ["memberId"], where: { createdAt: { gte: start, lt: end } }, _sum: { delta: true } }),
  ])

  // debt convention (lib/debt.ts): drinks - cupsMade + adjustments; positive = owes.
  const total = new Map<string, number>()
  const add = (id: string, n: number) => total.set(id, (total.get(id) ?? 0) + n)
  for (const s of allMade) add(s.madeById, -s._count.drinks)
  for (const d of allDrinks) add(d.memberId, d._count._all)
  for (const a of allAdj) add(a.memberId, a._sum.delta ?? 0)
  const monthAdjustments = new Map(monthAdj.map((a) => [a.memberId, a._sum.delta ?? 0]))
  const membersOut = members.map((m) => ({
    ...m,
    totalDebt: total.get(m.id) ?? 0,
    monthAdjustment: monthAdjustments.get(m.id) ?? 0,
  }))

  return NextResponse.json({ sessions, members: membersOut })
}
