"use client"

import { useState, useMemo, useEffect } from "react"
import { Clock, Coffee, Briefcase, Pencil, RotateCcw } from "lucide-react"
import type { MemberHistory } from "@/lib/memberHistory"
import { avatarColor } from "./avatarColor"
import { MakeTeaButton } from "../MakeTeaButton"

type SessionRow = {
  id: string
  madeAt: string
  makerId: string
  makerName: string
  loggerId: string
  loggerName: string
  drinkerIds: string[]
  drinkerNames: string[]
  taskType: string
  taskLabel: string | null
  isEdited: boolean
}

type MemberOption = { id: string; name: string }

function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

type Focus = { memberId: string; name: string; history: MemberHistory | null; error?: string | null; resetHref: string }

const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
const balText = (n: number) => (n > 0 ? `owes ${n}` : n < 0 ? `ahead ${-n}` : "settled")
// Hand-rolled formatting: Intl output differs between server Node and the
// browser (e.g. "12:08 AM" vs "12:08 am"), which breaks hydration.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}
const fmtDayLong = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number)
  return `${d} ${MONTHS_LONG[m - 1]}`
}
// Time depends on the viewer's timezone, so only render it after mount.
const fmtDateTime = (d: Date) => {
  const h = d.getHours()
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${String(h % 12 || 12).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`
}

export function CalendarHeatmap({
  year, month, sessions: allSessions, members, meId, focus,
}: {
  year: number; month: number; sessions: SessionRow[]; members: MemberOption[]; meId?: string; focus?: Focus
}) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  // Focus mode: only this person's sessions (made or drank).
  const sessions = useMemo(
    () => focus ? allSessions.filter((s) => s.makerId === focus.memberId || s.drinkerIds.includes(focus.memberId)) : allSessions,
    [allSessions, focus]
  )
  const focusDays = useMemo(() => new Map((focus?.history?.days ?? []).map((d) => [d.day, d])), [focus])
  const today = new Date()
  const todayKey = dayKey(today)
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth() + 1

  // Default to today when viewing the current month; otherwise no default selection.
  const [selectedDay, setSelectedDay] = useState<string | null>(isCurrentMonth ? todayKey : null)

  const byDay = useMemo(() => {
    const map = new Map<string, SessionRow[]>()
    for (const s of sessions) {
      const k = dayKey(new Date(s.madeAt))
      if (!map.has(k)) map.set(k, [])
      map.get(k)!.push(s)
    }
    return map
  }, [sessions])

  const firstDay = new Date(year, month - 1, 1)
  const startOffset = firstDay.getDay()
  const daysInMonth = new Date(year, month, 0).getDate()
  const cells: (number | null)[] = [...Array(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const displaySessions = selectedDay ? (byDay.get(selectedDay) ?? []) : sessions
  const showFade = displaySessions.length > 5

  return (
    <div className="space-y-4">
      {focus && (
        <div className="card rounded-2xl p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>{focus.name}</p>
            {focus.error && <p className="text-xs mt-1" style={{ color: "var(--danger)" }}>{focus.error}</p>}
            {focus.history && (() => {
              const h = focus.history
              const bal = h.currentBalance
              return (
                <>
                  <p className="text-sm font-medium mt-0.5" style={{ color: bal > 0 ? "var(--danger)" : bal < 0 ? "var(--success)" : "var(--muted)" }}>
                    Now {balText(bal)}{h.streak.since ? ` · ${h.streak.state === "owes" ? "owing" : "ahead"} since ${fmtDate(h.streak.since)}` : ""}
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>Start of month: {balText(h.openingBalance)}</p>
                </>
              )
            })()}
          </div>
          <a href={focus.resetHref} className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: "var(--muted-bg)", color: "var(--accent-dark)" }}>
            <RotateCcw className="w-3 h-3" /> Reset
          </a>
        </div>
      )}

      {/* Calendar grid — three states: no entries, has entries, selected */}
      <div className="card rounded-2xl p-4">
        <div className="grid grid-cols-7 gap-1.5 mb-1.5">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <div key={i} className="text-center text-[11px] font-medium py-1" style={{ color: "var(--muted)" }}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((day, i) => {
            if (day === null) return <div key={i} />
            const cellDate = new Date(year, month - 1, day)
            const key = dayKey(cellDate)
            const count = byDay.get(key)?.length ?? 0
            const isToday = key === todayKey
            const isSelected = selectedDay === key
            const isFuture = cellDate > today
            const fd = focusDays.get(key)
            const hasEntries = count > 0 || !!fd
            return (
              <button
                key={i}
                disabled={!hasEntries}
                onClick={() => setSelectedDay(isSelected ? null : key)}
                className="aspect-square rounded-lg flex flex-col items-center justify-center relative transition-transform disabled:cursor-default hover:enabled:-translate-y-0.5"
                style={{
                  background: isSelected ? "var(--accent-solid)" : fd ? (fd.net < 0 ? "var(--success-bg)" : fd.net > 0 ? "var(--danger-bg)" : "var(--accent-soft)") : hasEntries ? "var(--accent-soft)" : "var(--muted-bg)",
                  opacity: isFuture ? 0.4 : 1,
                  boxShadow: isToday ? "inset 0 0 0 2px var(--accent)" : "none",
                }}
              >
                <span className="text-xs font-semibold tabular" style={{ color: isSelected ? "#fff" : fd ? (fd.net < 0 ? "var(--success-dark)" : fd.net > 0 ? "var(--danger-dark)" : "var(--accent-dark)") : hasEntries ? "var(--accent-dark)" : "var(--ink)" }}>
                  {day}
                </span>
                {hasEntries && (
                  <span className="text-[9px] font-semibold tabular leading-none mt-0.5" style={{ color: isSelected ? "rgba(255,255,255,0.85)" : fd ? (fd.net < 0 ? "var(--success-dark)" : fd.net > 0 ? "var(--danger-dark)" : "var(--accent-dark)") : "var(--accent-dark)" }}>
                    {fd ? signed(fd.net) : count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 justify-end">
          {focus && (
            <>
              <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
                <span className="w-3 h-3 rounded" style={{ background: "var(--success-bg)" }} /> Made tea (credit)
              </span>
              <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
                <span className="w-3 h-3 rounded" style={{ background: "var(--danger-bg)" }} /> Drank (debit)
              </span>
            </>
          )}
          <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
            <span className="w-3 h-3 rounded" style={{ background: "var(--muted-bg)" }} /> No entries
          </span>
          <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
            <span className="w-3 h-3 rounded" style={{ background: "var(--accent-soft)" }} /> Has entries
          </span>
          <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
            <span className="w-3 h-3 rounded" style={{ background: "var(--accent-solid)" }} /> Selected
          </span>
        </div>
      </div>

      {/* Session list */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-wide flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
            <Clock className="w-3.5 h-3.5" />
            {selectedDay
              ? fmtDayLong(selectedDay)
              : `All sessions · ${sessions.length}`}
          </p>
          {selectedDay && (
            <button onClick={() => setSelectedDay(null)} className="text-xs font-semibold hover:opacity-70" style={{ color: "var(--accent-dark)" }}>
              Clear
            </button>
          )}
        </div>

        {focus && selectedDay && focusDays.get(selectedDay) && (() => {
          const d = focusDays.get(selectedDay)!
          return (
            <p className="text-xs mb-2 font-medium" style={{ color: d.balance > 0 ? "var(--danger)" : d.balance < 0 ? "var(--success)" : "var(--muted)" }}>
              Served {d.madeCups} · Drank {d.drank}{d.adjustment !== 0 ? ` · Adjustment ${signed(d.adjustment)}` : ""} · Balance after: {balText(d.balance)}
            </p>
          )
        })()}

        {displaySessions.length === 0 ? (
          <div className="card rounded-2xl py-10 text-center">
            <p className="text-sm" style={{ color: "var(--muted)" }}>No tea made {selectedDay ? "this day" : "this month"}.</p>
          </div>
        ) : (
          <div className={`space-y-2 board-scroll ${showFade ? "fade-scroll-y" : ""}`} style={showFade ? { maxHeight: 400, overflowY: "auto" } : undefined}>
            {displaySessions.map((s) => {
              const [bg, fg] = avatarColor(s.makerName)
              const onBehalf = s.loggerId !== s.makerId
              const isTea = s.taskType !== "other"
              const actionText = isTea ? "made tea" : `did: ${s.taskLabel || "a job"}`
              const canEdit = meId === s.makerId || meId === s.loggerId
              return (
                <div key={s.id} className="card rounded-xl px-4 py-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0" style={{ background: bg, color: fg }}>
                      {s.makerName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium flex items-center gap-1.5" style={{ color: "var(--ink)" }}>
                        {isTea ? <Coffee className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--muted)" }} /> : <Briefcase className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--muted)" }} />}
                        <span className="truncate">{s.makerName} {actionText}</span>
                      </p>
                      <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                        {mounted ? fmtDateTime(new Date(s.madeAt)) : ""}
                        {s.isEdited
                          ? <> · edited by {s.loggerName}</>
                          : onBehalf ? <> · logged by {s.loggerName}</> : <> · logged by self</>}
                      </p>
                      {s.drinkerNames.length > 0 && (
                        <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                          {isTea ? "Drank" : "Benefited"}: {s.drinkerNames.join(", ")}
                        </p>
                      )}
                    </div>
                    <span className="text-xs tabular font-medium px-2 py-1 rounded-full shrink-0" style={{ background: "var(--muted-bg)", color: "var(--muted)" }}>
                      {s.drinkerNames.length}
                    </span>
                    {canEdit && meId && (
                      <MakeTeaButton
                        myId={meId}
                        members={members}
                        editing={{
                          entryId: s.id,
                          madeAt: s.madeAt,
                          madeById: s.makerId,
                          drinkerIds: s.drinkerIds,
                          taskType: s.taskType,
                          taskLabel: s.taskLabel,
                        }}
                        trigger={(onClick) => (
                          <button
                            onClick={onClick}
                            className="flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
                            style={{ background: "var(--muted-bg)", color: "var(--muted)" }}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
