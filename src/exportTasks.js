import writeExcelFile from 'write-excel-file/browser'
import { RESULT_LABEL, scoreOf, fmtDate, taskLabel } from './taskUtils.js'

const FILL = { pass: '#dcfce7', revise: '#fef3c7', missing: '#fee2e2' }
const HEAD = { fontWeight: 'bold', backgroundColor: '#dbeafe', align: 'center', alignVertical: 'center', wrap: true }
const cen = (v, extra = {}) => ({ value: v, align: 'center', ...extra })

// ส่งออกคะแนนงานแล็บของกลุ่มเรียนเป็น Excel: แผ่นคะแนน + แผ่นหมายเหตุการแก้ไข
export async function exportTasks({ section, tasks, students, results }) {
  const head = ['ลำดับ', 'รหัสนักศึกษา', 'ชื่อ-นามสกุล',
    ...tasks.map(t => `${taskLabel(t)} (${+t.points} คะแนน${t.due_at ? `, ส่งภายใน ${fmtDate(t.due_at)}` : ''})`),
    'ผ่าน', 'แก้ไข', 'ไม่ส่ง', 'ยังไม่ตรวจ', 'คะแนนรวม', 'คะแนนเต็ม'].map(v => ({ value: v, ...HEAD }))
  const rows = [head]
  students.forEach((st, i) => {
    const cells = tasks.map(t => {
      const r = results.get(`${t.id}|${st.code}`)
      return r ? cen(RESULT_LABEL[r.status], { backgroundColor: FILL[r.status] }) : cen('')
    })
    const s = scoreOf(tasks, results, st.code)
    rows.push([cen(i + 1), st.code, st.name, ...cells,
      cen(s.counts.pass), cen(s.counts.revise), cen(s.counts.missing), cen(s.counts.pending),
      cen(s.score, { fontWeight: 'bold' }), cen(s.max)])
  })
  const score = {
    data: rows, sheet: 'คะแนนงานแล็บ', stickyRowsCount: 1, stickyColumnsCount: 3,
    columns: [{ width: 7 }, { width: 14 }, { width: 30 }, ...tasks.map(() => ({ width: 24 })),
      { width: 8 }, { width: 8 }, { width: 8 }, { width: 12 }, { width: 12 }, { width: 12 }],
  }

  const notes = [['งาน', 'รหัสนักศึกษา', 'ชื่อ-นามสกุล', 'สถานะ', 'หมายเหตุการแก้ไข'].map(v => ({ value: v, ...HEAD }))]
  const nameBy = new Map(students.map(s => [s.code, s.name]))
  for (const t of tasks) {
    for (const st of students) {
      const r = results.get(`${t.id}|${st.code}`)
      if (r && r.status === 'revise') notes.push([taskLabel(t), st.code, nameBy.get(st.code) ?? '', RESULT_LABEL[r.status], r.note ?? ''])
    }
  }
  const noteSheet = { data: notes, sheet: 'งานที่ต้องแก้ไข', stickyRowsCount: 1, columns: [{ width: 30 }, { width: 14 }, { width: 30 }, { width: 10 }, { width: 60 }] }

  const name = `tasks-${section.courses.code}-${String(section.term).replace('/', '-')}-g${section.group_no}.xlsx`
  const detail = {
    data: [['งาน', 'คะแนน', 'กำหนดส่ง', 'รายละเอียดงาน'].map(v => ({ value: v, ...HEAD })),
      ...tasks.map(t => [taskLabel(t), cen(+t.points), t.due_at ? fmtDate(t.due_at) : '', t.description ?? ''])],
    sheet: 'รายละเอียดงาน', stickyRowsCount: 1, columns: [{ width: 34 }, { width: 10 }, { width: 18 }, { width: 80 }],
  }
  await writeExcelFile([score, noteSheet, detail]).toFile(name)
}
