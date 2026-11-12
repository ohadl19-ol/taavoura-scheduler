// 📤 סידור לשליחה — טווח רציף לתובעים (גם על פני כמה חודשים), בלי להעתיק נתונים בין סידורים.
import { useEffect, useState } from 'react'
import type { AppConfig, ScheduleData } from '../types'
import { rangeLabel } from '../utils/dateUtils'
import { generateHTML } from '../utils/htmlExport'
import { generatePDF } from '../utils/pdfExport'
import { addDays, mergeRange, overlaps, ownerOf, sendDefaults } from '../utils/scheduleRange'

const he = (d: string) => { const [y, m, dd] = d.split('-'); return `${Number(dd)}.${Number(m)}.${y.slice(2)}` }

export default function SendRangeModal({ config, onClose }: { config: AppConfig; onClose: () => void }) {
  const [all, setAll] = useState<ScheduleData[] | null>(null)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    (async () => {
      const list = await window.api.schedule.list()
      const data = (await Promise.all(list.map(s => window.api.schedule.read(s.id)))).filter((x): x is ScheduleData => !!x)
      const d = sendDefaults(list)
      setAll(data); setStart(d.start); setEnd(d.end)
    })()
  }, [])

  const valid = !!all && !!start && !!end && start <= end
  const merged = valid ? mergeRange(all!, start, end) : null
  const clash = valid ? overlaps(all!, start, end) : []
  const used = valid ? getUsed(all!, start, end) : []
  const fname = `סידור-${config.branch}-${start}-${end}`

  const run = async (kind: 'html' | 'pdf' | 'pages') => {
    if (!merged) return
    setBusy(kind); setMsg('')
    try {
      if (kind === 'html') await window.api.export.html(`${fname}.html`, generateHTML(merged.data, config))
      else if (kind === 'pdf') await window.api.export.pdf(`${fname}.pdf`, generatePDF(merged.data, config))
      else {
        const { url, verified } = await window.api.pages.publish(config.githubToken!, generateHTML(merged.data, config))
        setMsg(verified ? `✅ פורסם — הקישור הועתק: ${url}` : `⚠️ הועלה אך האימות נכשל — ${url}`)
      }
    } catch (e) { setMsg('שגיאה: ' + (e instanceof Error ? e.message : String(e))) }
    setBusy('')
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>📤 סידור לשליחה</h2>
        <p className="continue-hint">טווח רציף לתובעים. הימים נלקחים מהסידורים החודשיים — שום דבר לא מועתק, כל תיקון בחודש מופיע בשליחה הבאה.</p>
        {!all ? <div className="loading">טוען…</div> : <>
          <label><span>מתאריך</span>
            <input type="date" value={start} onChange={e => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value) }} /></label>
          <label><span>עד תאריך</span>
            <input type="date" value={end} min={start} onChange={e => setEnd(e.target.value)} /></label>
          {valid && <div className="date-range-preview">{rangeLabel(start, end)}</div>}
          {valid && used.length > 0 && <p className="continue-hint">מתוך: {used.map(s => rangeLabel(s.startDate, s.endDate)).join(' + ')}</p>}
          {merged && merged.missing.length > 0 && (
            <div className="date-range-error">אין סידור לימים: {compress(merged.missing)} — הם יופיעו ריקים.</div>
          )}
          {clash.length > 0 && (
            <div className="date-range-error">ימים שנמצאים ביותר מסידור אחד: {compress(clash.map(c => c.date))}. נלקח הסידור בגרסה הגבוהה / המאוחר יותר.</div>
          )}
          {msg && <p className="continue-hint">{msg}</p>}
          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={onClose}>סגור</button>
            {config.githubToken && <button className="btn btn-drive" disabled={!valid || !!busy} onClick={() => run('pages')}>{busy === 'pages' ? 'מפרסם…' : '🌐 פרסם'}</button>}
            <button className="btn btn-success" disabled={!valid || !!busy} onClick={() => run('html')}>{busy === 'html' ? 'מייצא…' : '⬇ HTML'}</button>
            <button className="btn btn-primary" disabled={!valid || !!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'מייצא…' : '📄 PDF'}</button>
          </div>
        </>}
      </div>
    </div>
  )
}

function getUsed(all: ScheduleData[], start: string, end: string): ScheduleData[] {
  const ids: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const o = ownerOf(all, d)
    if (o && !ids.includes(o.id)) ids.push(o.id)
  }
  return ids.map(id => all.find(s => s.id === id)!)
}

/** רשימת תאריכים ← "21.11.26–25.11.26, 2.12.26" */
function compress(dates: string[]): string {
  const out: string[] = []
  let a = dates[0], b = dates[0]
  for (const d of dates.slice(1)) { if (d === addDays(b, 1)) b = d; else { out.push(a === b ? he(a) : `${he(a)}–${he(b)}`); a = b = d } }
  if (a) out.push(a === b ? he(a) : `${he(a)}–${he(b)}`)
  return out.slice(0, 6).join(', ') + (out.length > 6 ? '…' : '')
}
