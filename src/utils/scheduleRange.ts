// סידור לפי חודשים, ושליחה לפי טווח:
// כל יום שמור רק בסידור אחד (החודש שלו). "סידור לשליחה" מחבר כמה סידורים לטווח רציף אחד,
// והעורך מציג את השבוע שלפני/אחרי מהחודש השכן. המפתחות בסידור הם לפי מיקום היום בטווח
// ("dayIndex-prosecutorIndex"), ולכן ממירים אותם לפי התאריך.
import type { ScheduleData, ScheduleSummary } from '../types'
import { getDaysForSchedule } from './dateUtils'

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return iso(d) }
const monthEnd = (y: number, m: number) => iso(new Date(y, m + 1, 0))

/** איזה סידור "אחראי" על תאריך: מבין אלה שמכילים אותו — הגרסה הגבוהה, ואז ההתחלה המאוחרת */
export function ownerOf<T extends ScheduleSummary>(list: T[], date: string, excludeId?: string): T | undefined {
  return list
    .filter(s => s.id !== excludeId && s.startDate <= date && date <= s.endDate)
    .sort((a, b) => b.version - a.version || b.startDate.localeCompare(a.startDate) || b.id.localeCompare(a.id))[0]
}

/** ימים שמופיעים ביותר מסידור אחד (לא כולל גרסאות של אותו טווח) — להתרעה */
export function overlaps(list: ScheduleSummary[], start: string, end: string): { date: string; ids: string[] }[] {
  const out: { date: string; ids: string[] }[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const ranges = new Set(list.filter(s => s.startDate <= d && d <= s.endDate).map(s => `${s.startDate}|${s.endDate}`))
    if (ranges.size > 1) out.push({ date: d, ids: list.filter(s => s.startDate <= d && d <= s.endDate).map(s => s.id) })
  }
  return out
}

/** תאריכים מוצעים ל"החודש הבא": מהיום שאחרי הסידור האחרון ועד סוף החודש.
 *  אם הסידור האחרון לא נגמר בסוף חודש (למשל 20.11) — עד סוף החודש שאחריו, כדי ליישר לחודשים מלאים. */
export function nextMonthDefaults(list: ScheduleSummary[], today = new Date()): { start: string; end: string } {
  const lastEnd = list.map(s => s.endDate).sort().pop()
  const start = lastEnd ? addDays(lastEnd, 1) : iso(new Date(today.getFullYear(), today.getMonth(), 1))
  const d = parseDate(start)
  const end = d.getDate() === 1 ? monthEnd(d.getFullYear(), d.getMonth()) : monthEnd(d.getFullYear(), d.getMonth() + 1)
  return { start, end }
}

/** ברירת מחדל לשליחה: שבוע לפני היום ועד סוף הסידור האחרון */
export function sendDefaults(list: ScheduleSummary[], today = new Date()): { start: string; end: string } {
  const start = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7))
  const lastEnd = list.map(s => s.endDate).sort().pop()
  return { start, end: lastEnd && lastEnd >= start ? lastEnd : addDays(start, 30) }
}

/** סידור "וירטואלי" לטווח, שמורכב מכמה סידורים — לייצוא לתובעים. בלי judgeLoad (פנימי). */
export function mergeRange(sources: ScheduleData[], startDate: string, endDate: string): { data: ScheduleData; missing: string[] } {
  const days = getDaysForSchedule(startDate, endDate)
  const data: ScheduleData = { id: `range-${startDate}-${endDate}`, startDate, endDate, version: 1, assignments: {}, createdAt: '', updatedAt: '' }
  const partial: Record<string, string> = {}, notes: Record<string, string> = {}, loc: NonNullable<ScheduleData['judgeLocation']> = {}
  const idxCache = new Map<string, Map<string, number>>()
  const missing: string[] = []
  days.forEach((day, ni) => {
    const src = ownerOf(sources, day.date)
    if (!src) { if (!day.isWeekend) missing.push(day.date); return }
    let idx = idxCache.get(src.id)
    if (!idx) { idx = new Map(getDaysForSchedule(src.startDate, src.endDate).map((d, i) => [d.date, i])); idxCache.set(src.id, idx) }
    const oi = idx.get(day.date)!
    for (const [k, v] of Object.entries(src.assignments)) {
      const [d, p] = k.split('-')
      if (Number(d) === oi && v) data.assignments[`${ni}-${p}`] = v
    }
    for (const [k, v] of Object.entries(src.partialConstraints ?? {})) {
      const [d, p] = k.split('-')
      if (Number(d) === oi && v) partial[`${ni}-${p}`] = v
    }
    const note = src.dayNotes?.[oi]
    if (note) notes[ni] = note
    if (src.judgeLocation?.[day.date]) loc[day.date] = src.judgeLocation[day.date]
  })
  if (Object.keys(partial).length) data.partialConstraints = partial
  if (Object.keys(notes).length) data.dayNotes = notes
  if (Object.keys(loc).length) data.judgeLocation = loc
  return { data, missing }
}
