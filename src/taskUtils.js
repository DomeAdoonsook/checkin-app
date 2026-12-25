// ตรรกะงานแล็บ: สถานะ ผ่าน/แก้ไข/ไม่ส่ง, กำหนดส่ง, คะแนน (ฟังก์ชันล้วน)
export const RESULT_LABEL = { pass: 'ผ่าน', revise: 'แก้ไข', missing: 'ไม่ส่ง' }
const SOON_HOURS = 72     // ใกล้ครบกำหนดภายใน 3 วัน = ควรแจ้งเตือน

const fmtDate = d => new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export { fmtDate }

// ป้ายชื่องาน: "งานที่ 1" หรือ "งานที่ 1: ชื่องาน" (ไม่ซ้ำคำ ถ้ายังใช้ชื่อเริ่มต้น)
export function taskLabel(t) {
  const def = `งานที่ ${t.seq}`
  const name = (t.title ?? '').trim()
  return name && name !== def ? `${def}: ${name}` : def
}

// ค่าสำหรับ <input type="datetime-local"> <-> ISO
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso), p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const fromLocalInput = v => (v ? new Date(v).toISOString() : null)

// สถานะของงานหนึ่งชิ้นสำหรับนักศึกษาหนึ่งคน
//  tone: pass | ok | risk | fail (ใช้สีป้ายเดียวกับสถานะการเข้าเรียน), attention = ควรแจ้งเตือน
export function taskInfo(task, result, now = new Date()) {
  const st = result?.status
  if (st === 'pass') return { key: 'pass', label: 'ผ่านแล้ว', tone: 'pass', attention: false }
  if (st === 'revise') return { key: 'revise', label: 'ต้องแก้ไข', tone: 'risk', attention: true }
  if (st === 'missing') return { key: 'missing', label: 'ไม่ส่ง', tone: 'fail', attention: true }
  if (!task.due_at) return { key: 'open', label: 'ยังไม่ตรวจ', tone: 'ok', attention: false }
  const ms = new Date(task.due_at) - now
  if (ms < 0) return { key: 'overdue', label: `เลยกำหนดส่งแล้ว (${fmtDate(task.due_at)})`, tone: 'fail', attention: true }
  const hours = ms / 36e5
  const left = hours < 24 ? `เหลือ ${Math.max(1, Math.ceil(hours))} ชม.` : `เหลือ ${Math.ceil(hours / 24)} วัน`
  const soon = hours <= SOON_HOURS
  return { key: soon ? 'soon' : 'open', label: `กำหนดส่ง ${fmtDate(task.due_at)} (${left})`, tone: soon ? 'risk' : 'ok', attention: soon }
}

// คะแนนรวมของนักศึกษา: ผลรวมคะแนนของงานที่ "ผ่าน"
// results: Map ของ `${task_id}|${student_code}` -> { status, note }
export function scoreOf(tasks, results, code) {
  let score = 0, max = 0
  const c = { pass: 0, revise: 0, missing: 0, pending: 0 }
  for (const t of tasks) {
    max += +t.points
    const r = results.get(`${t.id}|${code}`)
    if (!r) { c.pending++; continue }
    c[r.status]++
    if (r.status === 'pass') score += +t.points
  }
  return { score, max, counts: c }
}
