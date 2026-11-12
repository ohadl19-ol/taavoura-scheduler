// ➡️ המשך סידור — סידור חדש שמתחיל שבוע אחורה מהיום, עם מה שכבר שובץ בימים החופפים לסידור הקודם.
// המפתחות בסידור הם לפי מיקום היום בטווח ("dayIndex-prosecutorIndex"), ולכן ממירים אותם לפי התאריך.
import type { ScheduleData } from '../types'
import { getDaysForSchedule } from './dateUtils'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

/** תאריכים מוצעים: התחלה — שבוע לפני היום; סיום — חודש אחרי סוף הסידור הקודם */
export function continueDefaults(prevEnd: string, today = new Date()): { start: string; end: string } {
  const s = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7)
  const e = parse(prevEnd)
  const day = e.getDate()
  const next = new Date(e.getFullYear(), e.getMonth() + 1, 1)
  const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(day, last))
  return { start: iso(s), end: iso(next) }
}

/** מעתיק מהסידור הקודם את מה ששייך לימים שבטווח החדש */
export function continueSchedule(prev: ScheduleData, startDate: string, endDate: string, id: string, version: number, now = new Date().toISOString()): ScheduleData {
  const oldDays = getDaysForSchedule(prev.startDate, prev.endDate).map(d => d.date)
  const newIdx = new Map(getDaysForSchedule(startDate, endDate).map((d, i) => [d.date, i]))
  const mapDay = (oldI: number) => newIdx.get(oldDays[oldI])
  const remapCells = <T,>(src: Record<string, T> | undefined): Record<string, T> => {
    const out: Record<string, T> = {}
    for (const [k, v] of Object.entries(src ?? {})) {
      const [d, p] = k.split('-')
      const ni = mapDay(Number(d))
      if (ni !== undefined && v != null) out[`${ni}-${p}`] = v
    }
    return out
  }
  const dayNotes: Record<string, string> = {}
  for (const [k, v] of Object.entries(prev.dayNotes ?? {})) { const ni = mapDay(Number(k)); if (ni !== undefined && v) dayNotes[String(ni)] = v }
  const inRange = (date: string) => date >= startDate && date <= endDate
  const judgeLocation = Object.fromEntries(Object.entries(prev.judgeLocation ?? {}).filter(([d]) => inRange(d)))
  const judgeLoad = prev.judgeLoad && { ...prev.judgeLoad, days: Object.fromEntries(Object.entries(prev.judgeLoad.days).filter(([d]) => inRange(d))) }

  const data: ScheduleData = { id, startDate, endDate, version, assignments: remapCells(prev.assignments), createdAt: now, updatedAt: now }
  const constraints = remapCells(prev.constraints)
  const partial = remapCells(prev.partialConstraints)
  if (Object.keys(constraints).length) data.constraints = constraints
  if (Object.keys(partial).length) data.partialConstraints = partial
  if (Object.keys(dayNotes).length) data.dayNotes = dayNotes
  if (Object.keys(judgeLocation).length) data.judgeLocation = judgeLocation
  if (judgeLoad && Object.keys(judgeLoad.days).length) data.judgeLoad = judgeLoad
  return data
}
