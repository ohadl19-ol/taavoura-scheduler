import ExcelJS from 'exceljs'

export interface TemplatePayload {
  filename: string
  title: string
  prosecutors: string[]
  rows: { date: string; day: string; weekend: boolean; cells: string[]; judges?: ({ n: number; note: string } | null)[] }[]
  options: string[]
  judges?: string[]       // לצביעת תאי שופט בגיליון "לתובעים"
  judgeCols?: { label: string; match: string }[]   // יומן שופטים — רק בתבנית למכין, לא בסידור לתובעים
  busyThreshold?: number
}

export const colLetter = (n: number): string => {
  let s = ''
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) }
  return s
}


/** בונה את קובץ התבנית למכין הסידור */
export async function writeTemplate(p: TemplatePayload, filePath: string) {
  // עמודה לכל שופט (מיומן השופטים) — רק בתבנית למכין, לא בסידור לתובעים.
  // הצבע מתעדכן ב-Excel תוך כדי מילוי: אדום = יושב ואין תובע, ירוק = יש תובע.
  const jc = p.judgeCols ?? []
  const lead = 2 + jc.length
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('סידור', {
    views: [{ rightToLeft: true, state: 'frozen', xSplit: lead, ySplit: 2 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },   // הדפסה בעמוד אחד
  })
  const lists = wb.addWorksheet('רשימות', { state: 'hidden' })
  p.options.forEach((o, i) => { lists.getCell(i + 1, 1).value = o })

  const lastCol = p.prosecutors.length + lead
  ws.mergeCells(1, 1, 1, lastCol)
  const t = ws.getCell(1, 1)
  t.value = p.title
  t.font = { bold: true, size: 13, color: { argb: 'FF1E3A5F' } }
  t.alignment = { horizontal: 'center' }

  const hdr = ws.getRow(2)
  ;['תאריך', 'יום', ...jc.map(j => `⚖️ ${j.label}`), ...p.prosecutors].forEach((h, i) => { hdr.getCell(i + 1).value = h })
  hdr.eachCell(c => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.alignment = { horizontal: 'center' }
  })

  const listRef = `'רשימות'!$A$1:$A$${Math.max(1, p.options.length)}`
  p.rows.forEach((r, i) => {
    const row = ws.getRow(i + 3)
    row.getCell(1).value = r.date
    row.getCell(2).value = r.day
    jc.forEach((_, k) => {
      const v = r.judges?.[k]
      const cell = row.getCell(3 + k)
      if (v) { cell.value = v.n; cell.note = v.note } else cell.value = null
    })
    r.cells.forEach((v, ci) => { row.getCell(ci + lead + 1).value = v || null })
    for (let c = 1; c <= lastCol; c++) {
      const cell = row.getCell(c)
      cell.alignment = { horizontal: 'center' }
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } }, left: { style: 'thin', color: { argb: 'FFE5E7EB' } } }
      if (r.weekend) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }
      if (c <= 2) cell.font = { bold: true }
      else if (c <= lead) {
        cell.font = { bold: true, color: { argb: 'FF7C2D12' } }
        cell.numFmt = '0;-0;""'   // 0 = לא יושב — מוסתר
        if (!r.weekend) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } }
      }
      else cell.dataValidation = {
        type: 'list', allowBlank: true, formulae: [listRef],
        showErrorMessage: false,  // מותר גם להקליד טקסט חופשי
      }
    }
  })

  ws.getColumn(1).width = 12
  ws.getColumn(2).width = 8
  jc.forEach((_, k) => { ws.getColumn(3 + k).width = 9 })
  for (let c = lead + 1; c <= lastCol; c++) ws.getColumn(c).width = 14

  const note = ws.getRow(p.rows.length + 4).getCell(1)
  note.value = 'בחרו מהרשימה הנפתחת בכל תא, או הקלידו טקסט חופשי. אין לשנות את שמות התובעים בכותרת ואת עמודת התאריך.'
  note.font = { italic: true, color: { argb: 'FF6B7280' } }
  if (jc.length) {
    const first = 3, last = p.rows.length + 2
    const pros = `$${colLetter(lead + 1)}${first}:$${colLetter(lastCol)}${first}`
    const fill = (argb: string) => ({ fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb } } })
    const T = p.busyThreshold ?? 100
    jc.forEach((j, k) => {
      const L = colLetter(3 + k), c = `${L}${first}`, cnt = `COUNTIF(${pros},"*${j.match.replace(/"/g, '""')}*")`
      ws.addConditionalFormatting({
        ref: `${L}${first}:${L}${last}`,
        rules: [
          { type: 'expression', priority: 1, formulae: [`AND(ISNUMBER(${c}),${c}>0,${cnt}=0)`], style: fill('FFFCA5A5') },
          { type: 'expression', priority: 2, formulae: [`AND(ISNUMBER(${c}),${c}=0,${cnt}>0)`], style: fill('FFFDBA74') },
          { type: 'expression', priority: 3, formulae: [`AND(ISNUMBER(${c}),${c}>=${T},${cnt}=1)`], style: fill('FFFDE68A') },
          { type: 'expression', priority: 4, formulae: [`AND(ISNUMBER(${c}),${c}>0,${cnt}>0)`], style: fill('FFBBF7D0') },
        ],
      })
    })
    const lines = [
      '⚖️ עמודות השופטים — מספר הדיונים ביום לפי נט המשפט (לא כולל תיקים חסויים). מעבר עם העכבר על מספר מציג פירוט.',
      `🔴 אדום = השופט יושב ואין תובע בשורה · 🟢 ירוק = יש תובע · 🟠 כתום = שובץ תובע אבל השופט לא יושב · 🟡 צהוב = ${T}+ דיונים עם תובע אחד. "גישור" נחשב לאותה ישיבה.`,
      'לשימוש פנימי בלבד — לא להעביר לתובעים.',
    ]
    lines.forEach((text, i) => {
      const n = ws.getRow(p.rows.length + 5 + i).getCell(1)
      n.value = text
      n.font = { italic: true, color: { argb: 'FF7C2D12' } }
    })
  }

  addPublishSheet(wb, p, lead, 'לתובעים', 'one')
  addPublishSheet(wb, p, lead, 'לתובעים - שבוע לעמוד', 'weekly')
  addInstructionsSheet(wb, jc.length > 0)
  await wb.xlsx.writeFile(filePath)
}

// ── גיליון "לתובעים": אותו סידור בלי עמודות השופטים, מוכן ל-PDF לווטסאפ ────────
// התאים הם נוסחאות שמפנות לגיליון "סידור" — מתעדכן לבד תוך כדי מילוי.
function addPublishSheet(wb: ExcelJS.Workbook, p: TemplatePayload, lead: number, name: string, mode: 'one' | 'weekly') {
  const ws = wb.addWorksheet(name, {
    views: [{ rightToLeft: true, state: 'frozen', xSplit: 2, ySplit: 2 }],
    pageSetup: {
      // one: הכול בעמוד אחד (גם "הדפסת בחירה" של כמה שבועות נכנסת לעמוד אחד). weekly: עמוד לכל שבוע.
      paperSize: 9, orientation: mode === 'one' ? 'portrait' : 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: mode === 'one' ? 1 : 0,
      horizontalCentered: true, printTitlesRow: '1:2',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  })
  const lists = wb.getWorksheet('רשימות')!
  // שופטים לצביעה (צהוב) — עמודה B ברשימות הנסתרות
  const judgeNames = p.judges ?? []
  if (mode === 'one') judgeNames.forEach((j, i) => { lists.getCell(i + 1, 2).value = j })

  const lastCol = p.prosecutors.length + 2
  ws.mergeCells(1, 1, 1, lastCol)
  const t = ws.getCell(1, 1)
  t.value = p.title.replace(/^סידור עבודה\s*/, 'סידור עבודה ')
  t.font = { bold: true, size: 15, color: { argb: 'FF1E3A5F' } }
  t.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(1).height = 26

  const hdr = ws.getRow(2)
  ;['תאריך', 'יום', ...p.prosecutors].forEach((h, i) => {
    const c = hdr.getCell(i + 1)
    c.value = h
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }
    c.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
    c.alignment = { horizontal: 'center', vertical: 'middle' }
  })
  hdr.height = 22

  const thin = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } }
  p.rows.forEach((r, i) => {
    const rn = i + 3
    const row = ws.getRow(rn)
    row.height = 20
    row.getCell(1).value = r.date
    row.getCell(2).value = r.day
    p.prosecutors.forEach((_, ci) => {
      const src = `'סידור'!${colLetter(lead + 1 + ci)}${rn}`
      row.getCell(3 + ci).value = { formula: `IF(${src}="","",${src})`, result: r.cells[ci] || '' }
    })
    for (let c = 1; c <= lastCol; c++) {
      const cell = row.getCell(c)
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      cell.border = { top: thin, bottom: thin, left: thin, right: thin }
      cell.font = { size: 12, bold: c <= 2 }
      if (r.weekend) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }
      // קו עבה בסוף כל שבוע — קל לסמן שבועות להדפסה
      if (r.day === 'שבת') cell.border = { ...cell.border, bottom: { style: 'medium', color: { argb: 'FF1E3A5F' } } }
    }
    if (mode === 'weekly' && r.day === 'שבת' && i < p.rows.length - 1) row.addPageBreak()
  })

  ws.getColumn(1).width = 11
  ws.getColumn(2).width = 8
  for (let c = 3; c <= lastCol; c++) ws.getColumn(c).width = 13

  // צבעים כמו באפליקציה: עצורים אדום, שופט צהוב, משרד סגול, אחר אפור
  const first = 3, last = p.rows.length + 2
  const ref = `C${first}:${colLetter(lastCol)}${last}`
  const fill = (argb: string) => ({ fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb } } })
  const judgesRef = `'רשימות'!$B$1:$B$${Math.max(1, judgeNames.length)}`
  ws.addConditionalFormatting({
    ref,
    rules: [
      { type: 'expression', priority: 1, formulae: ['ISNUMBER(SEARCH("עצורים",C3))'], style: fill('FFFECACA') },
      { type: 'expression', priority: 2, formulae: [`AND(C3<>"",SUMPRODUCT(--ISNUMBER(SEARCH(${judgesRef},C3)))>0)`], style: fill('FFFEF08A') },
      { type: 'expression', priority: 3, formulae: ['ISNUMBER(SEARCH("משרד",C3))'], style: fill('FFE9D5FF') },
      { type: 'expression', priority: 4, formulae: ['C3<>""'], style: fill('FFE5E7EB') },
    ],
  })
}

function addInstructionsSheet(wb: ExcelJS.Workbook, withJudges: boolean) {
  const ws = wb.addWorksheet('הוראות', { views: [{ rightToLeft: true }] })
  ws.getColumn(1).width = 110
  const lines: [string, boolean?][] = [
    ['איך עובדים עם הקובץ', true],
    [''],
    ['1. ממלאים את הסידור בגיליון "סידור" — בחירה מהרשימה הנפתחת או הקלדה חופשית.'],
    ...(withJudges ? [['   עמודות ⚖️ השופטים מראות כמה דיונים יש לכל שופט ומתי חסר תובע (אדום). הן לשימוש פנימי בלבד.'] as [string]] : []),
    [''],
    ['2. פרסום לתובעים — הגיליונות לתובעים מתעדכנים לבד, בלי נתוני השופטים. שלוש אפשרויות:', true],
    ['   א. הכול בעמוד אחד — גיליון "לתובעים".'],
    ['   ב. שבוע בכל עמוד — גיליון "לתובעים - שבוע לעמוד".'],
    ['   ג. רק חלק מהשבועות, בעמוד אחד — בגיליון "לתובעים" מסמנים עם העכבר את השורות של השבועות הרצויים'],
    ['      (בין השבועות יש קו כחול עבה), ואז קובץ ← הדפסה ← "הדפס בחירה" / "Selection". הכותרת עם שמות התובעים מתווספת לבד.'],
    ['   • PDF לווטסאפ: מהגיליון הרצוי ← קובץ ← שמירה בשם / ייצוא ← PDF ← "גיליון נוכחי" (לא "כל החוברת").'],
    ['     לשבועות נבחרים: מסמנים, הדפסה ← "הדפס בחירה" ← שמירה כ-PDF.'],
    ['   • בטלפון (Excel): פותחים את הגיליון הרצוי ← שיתוף ← PDF.'],
    ['   ⚠️ לתובעים שולחים רק את ה-PDF — לא את קובץ ה-Excel (בו נמצאים נתוני השופטים).', true],
    [''],
    ['3. מחזירים לעוהד את קובץ ה-Excel עצמו (כמו שהוא, אחרי המילוי) — הוא מכניס אותו לאפליקציית הסידור.', true],
    [''],
    ['לא לשנות את שמות התובעים בכותרת ואת עמודת התאריך.'],
  ]
  lines.forEach(([text, bold], i) => {
    const c = ws.getCell(i + 1, 1)
    c.value = text
    c.font = { size: i === 0 ? 16 : 13, bold: !!bold, color: { argb: i === 0 ? 'FF1E3A5F' : 'FF111827' } }
    c.alignment = { horizontal: 'right', wrapText: true }
  })
}
