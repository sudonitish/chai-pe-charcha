// Debt convention matches lib/debt.ts: debt = drinks - cupsMade + adjustments.
// Positive = owes cups, negative = ahead (made more than drank).

export type DayHistory = {
  day: string // YYYY-MM-DD, server-local time (same bucketing as the overview calendar)
  madeCups: number // cups served to others that day (credit)
  drank: number // cups drunk that day (debit)
  adjustment: number // manual corrections / archive deltas that day
  net: number // drank - madeCups + adjustment (positive = owes more)
  balance: number // running debt at end of day
}

export type MemberHistory = {
  openingBalance: number // debt at start of month
  currentBalance: number // debt right now (all time)
  // Start of the current streak on the current side of zero; null when balance is 0
  // or the member has never been on that side before their first event.
  streak: { state: "owes" | "ahead" | "settled"; since: string | null }
  days: DayHistory[] // only days with activity in the requested month
}

type Input = {
  year: number
  month: number
  made: { at: Date; cups: number }[]
  drank: { at: Date }[]
  adjustments: { at: Date; delta: number }[]
}

function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function buildMemberHistory({ year, month, made, drank, adjustments }: Input): MemberHistory {
  // Collapse all events to per-day deltas over all time.
  const perDay = new Map<string, { madeCups: number; drank: number; adjustment: number }>()
  const slot = (d: Date) => {
    const k = dayKey(d)
    let v = perDay.get(k)
    if (!v) perDay.set(k, (v = { madeCups: 0, drank: 0, adjustment: 0 }))
    return v
  }
  for (const m of made) slot(m.at).madeCups += m.cups
  for (const d of drank) slot(d.at).drank += 1
  for (const a of adjustments) slot(a.at).adjustment += a.delta

  const keys = [...perDay.keys()].sort() // ISO date strings sort chronologically

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`
  const nextY = month === 12 ? year + 1 : year
  const nextM = month === 12 ? 1 : month + 1
  const monthEnd = `${nextY}-${String(nextM).padStart(2, "0")}-01` // exclusive

  let balance = 0
  let openingBalance = 0
  let openingSet = false
  let streakSince: string | null = null
  let prevSign = 0
  const days: DayHistory[] = []

  for (const k of keys) {
    const v = perDay.get(k)!
    const net = v.drank - v.madeCups + v.adjustment
    if (k >= monthStart && !openingSet) { openingBalance = balance; openingSet = true }
    balance += net
    const sign = Math.sign(balance)
    if (sign !== prevSign) streakSince = sign === 0 ? null : k
    prevSign = sign
    if (k >= monthStart && k < monthEnd) days.push({ day: k, ...v, net, balance })
  }


  // No event in/after the month: everything happened before it.
  if (!openingSet) openingBalance = balance

  const state = balance > 0 ? "owes" : balance < 0 ? "ahead" : "settled"
  return { openingBalance, currentBalance: balance, streak: { state, since: streakSince }, days }
}
