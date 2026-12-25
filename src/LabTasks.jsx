import { useEffect, useMemo, useState } from 'react'
import { supabase, errMsg } from './supabase.js'
import { fetchAll } from './exportAttendance.js'
import { exportTasks } from './exportTasks.js'
import { RESULT_LABEL, taskInfo, taskLabel, scoreOf, fmtDate, toLocalInput, fromLocalInput } from './taskUtils.js'
import Icon from './Icon.jsx'

const STATUSES = ['pass', 'revise', 'missing']
const SECTION_COLS = 'id, term, group_no, courses(code, name)'
const read = (k, d) => { try { return sessionStorage.getItem(k) ?? d } catch { return d } }

// ช่องหมายเหตุของ "แก้ไข": บันทึกเมื่อพิมพ์เสร็จ (เมื่อออกจากช่อง) ไม่บังคับกรอก
function NoteInput({ value, onSave }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  return (
    <input className="noteinput" placeholder="หมายเหตุการแก้ไข (ไม่บังคับ)" value={v} maxLength={500}
      onChange={e => setV(e.target.value)}
      onBlur={() => { if (v !== (value ?? '')) onSave(v) }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
  )
}

// แถวจัดการงาน 1 ชิ้น: แก้ชื่อ/รายละเอียด/คะแนน/กำหนดส่ง
function TaskRow({ task, onSave, onDelete }) {
  const init = () => ({ title: task.title, desc: task.description ?? '', points: String(+task.points), due: toLocalInput(task.due_at) })
  const [f, setF] = useState(init)
  useEffect(() => setF(init()), [task.id, task.title, task.description, task.points, task.due_at])
  const changed = {
    title: f.title.trim() !== task.title,
    description: f.desc.trim() !== (task.description ?? '').trim(),
    points: +f.points !== +task.points,
    due_at: f.due !== toLocalInput(task.due_at),
  }
  const dirty = Object.values(changed).some(Boolean)
  function save() {
    const patch = {}   // ส่งเฉพาะช่องที่เปลี่ยน
    if (changed.title) patch.title = f.title.trim()
    if (changed.description) patch.description = f.desc.trim() || null
    if (changed.points) patch.points = Math.max(0, +f.points || 0)
    if (changed.due_at) patch.due_at = fromLocalInput(f.due)
    onSave(task, patch)
  }
  return (
    <div className="taskrow">
      <b className="taskno">งานที่ {task.seq}</b>
      <input className="tasktitle" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="ชื่องาน เช่น วัดคุณภาพน้ำ" />
      <label className="inline">คะแนน
        <input type="number" min="0" step="0.5" value={f.points} onChange={e => setF({ ...f, points: e.target.value })} />
      </label>
      <label className="inline">กำหนดส่ง
        <input type="datetime-local" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} />
      </label>
      <textarea className="taskdescin" rows={2} maxLength={4000} value={f.desc} onChange={e => setF({ ...f, desc: e.target.value })}
        placeholder="รายละเอียดงาน / สิ่งที่ให้นักศึกษาทำ (ไม่บังคับ นักศึกษาจะเห็นข้อความนี้)" />
      <button className="smallbtn" disabled={!dirty || !f.title.trim()} onClick={save}>บันทึก</button>
      <button className="link danger-link" onClick={() => onDelete(task)}><Icon name="trash" size={16} /> ลบ</button>
    </div>
  )
}

// เมนู "งานแล็บ": สร้างงาน กำหนดส่ง ตรวจ ผ่าน/แก้ไข/ไม่ส่ง และดูสรุปคะแนน
export default function LabTasks({ isAdmin }) {
  const [sections, setSections] = useState(null)
  const [sid, setSid] = useState(() => read('tasksSection', ''))
  const [tasks, setTasks] = useState([])
  const [students, setStudents] = useState([])
  const [results, setResults] = useState(new Map())
  const [tab, setTab] = useState('grade')
  const [selTask, setSelTask] = useState('')
  const [picked, setPicked] = useState(new Set())
  const [onlyPending, setOnlyPending] = useState(false)
  const [msg, setMsg] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [nf, setNf] = useState({ count: '8', points: '1', due: '' })    // ฟอร์มสร้างงานหลายชิ้น

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      let list
      if (isAdmin) {
        const { data } = await supabase.from('sections').select(SECTION_COLS).order('term', { ascending: false })
        list = data ?? []
      } else {
        const { data } = await supabase.from('section_teachers').select(`sections(${SECTION_COLS})`).eq('teacher_id', session.user.id)
        list = (data ?? []).map(r => r.sections).filter(Boolean)
      }
      setSections(list)
      setSid(cur => (list.some(s => s.id === cur) ? cur : list[0]?.id ?? ''))
    })()
  }, [isAdmin])

  const section = sections?.find(s => s.id === sid)

  async function load() {
    if (!section) return
    try {
      const t = await fetchAll(() => supabase.from('lab_tasks').select('*').eq('section_id', section.id).eq('kind', 'lab').order('seq'))
      const enr = await fetchAll(() => supabase.from('enrollments').select('student_code, students(full_name)').eq('section_id', section.id).order('student_code'))
      const ids = t.map(x => x.id), rs = []
      for (let i = 0; i < ids.length; i += 20) {
        rs.push(...await fetchAll(() => supabase.from('task_results').select('task_id, student_code, status, note')
          .in('task_id', ids.slice(i, i + 20)).order('task_id').order('student_code')))
      }
      setTasks(t)
      setStudents(enr.map(e => ({ code: e.student_code, name: e.students?.full_name ?? '' })))
      setResults(new Map(rs.map(r => [`${r.task_id}|${r.student_code}`, r])))
      setSelTask(cur => (t.some(x => x.id === cur) ? cur : t[0]?.id ?? ''))
      setLoaded(true)
    } catch (e) { setMsg(errMsg(e)); setLoaded(true) }
  }
  useEffect(() => { setLoaded(false); setPicked(new Set()); setMsg(''); setNote(''); load() }, [section?.id])

  function pick(id) { setSid(id); try { sessionStorage.setItem('tasksSection', id) } catch { /* ignore */ } }

  // ---------- จัดการงาน ----------
  async function addTasks() {
    setMsg(''); setNote('')
    const n = Math.min(30, Math.max(1, parseInt(nf.count, 10) || 0))
    const start = tasks.reduce((m, t) => Math.max(m, t.seq), 0)
    if (start + n > 200) return setMsg('จำนวนงานรวมเกินที่รองรับ (200)')
    setBusy(true)
    const rows = Array.from({ length: n }, (_, i) => ({
      section_id: section.id, kind: 'lab', seq: start + i + 1, title: `งานที่ ${start + i + 1}`,
      points: Math.max(0, +nf.points || 0), due_at: fromLocalInput(nf.due),
    }))
    const { error } = await supabase.from('lab_tasks').insert(rows)
    setBusy(false)
    if (error) return setMsg(errMsg(error))
    setNote(`สร้างงานใหม่ ${n} ชิ้นแล้ว แก้ชื่อ คะแนน และกำหนดส่งรายชิ้นได้ด้านล่าง`)
    await load()
  }

  async function saveTask(task, patch) {
    setMsg(''); setNote('')
    const { error } = await supabase.from('lab_tasks').update(patch).eq('id', task.id)
    if (error) return setMsg(errMsg(error))
    setNote('บันทึกงานแล้ว'); await load()
  }

  async function deleteTask(task) {
    const graded = students.filter(s => results.has(`${task.id}|${s.code}`)).length
    if (!confirm(`ลบ "${taskLabel(task)}" ?\n${graded ? `ผลการตรวจ ${graded} รายการจะถูกลบด้วย ` : ''}กู้คืนไม่ได้`)) return
    setMsg(''); setNote('')
    const { data, error } = await supabase.from('lab_tasks').delete().eq('id', task.id).select('id')
    if (error || !data?.length) return setMsg(error ? errMsg(error) : 'ลบไม่ได้ (ไม่มีสิทธิ์)')
    await load()
  }

  // ---------- ตรวจงาน ----------
  // status = null คือล้างผล (กลับเป็นยังไม่ตรวจ) ปรับหน้าจอทันทีแล้วค่อยบันทึก ถ้าพลาดจะโหลดใหม่
  async function applyStatus(task, codes, status, noteText = null) {
    setMsg(''); setNote('')
    const keepNote = status === 'revise' ? (noteText?.trim() || null) : null
    setResults(prev => {
      const m = new Map(prev)
      for (const c of codes) {
        const k = `${task.id}|${c}`
        if (status) m.set(k, { task_id: task.id, student_code: c, status, note: keepNote })
        else m.delete(k)
      }
      return m
    })
    const { error } = await supabase.rpc('grade_task', { p_task: task.id, p_students: codes, p_status: status, p_note: keepNote })
    if (error) { setMsg(errMsg(error)); await load() }
  }

  const task = tasks.find(t => t.id === selTask)
  const rowsView = useMemo(
    () => students.filter(s => !onlyPending || !results.has(`${selTask}|${s.code}`)),
    [students, results, selTask, onlyPending])
  const counts = useMemo(() => {
    const c = { pass: 0, revise: 0, missing: 0, pending: 0 }
    for (const s of students) { const r = results.get(`${selTask}|${s.code}`); c[r ? r.status : 'pending']++ }
    return c
  }, [students, results, selTask])

  const allPicked = rowsView.length > 0 && rowsView.every(s => picked.has(s.code))
  function togglePick(code) { setPicked(p => { const n = new Set(p); n.has(code) ? n.delete(code) : n.add(code); return n }) }
  function toggleAll() { setPicked(allPicked ? new Set() : new Set(rowsView.map(s => s.code))) }
  async function bulk(status) {
    if (!picked.size) return
    await applyStatus(task, [...picked], status)
    setPicked(new Set())
  }

  async function doExport() {
    setMsg('')
    try { await exportTasks({ section, tasks, students, results }) } catch (e) { setMsg('ส่งออกไม่สำเร็จ: ' + errMsg(e)) }
  }

  if (sections === null) return <p className="muted">กำลังโหลด…</p>
  if (sections.length === 0) return <p className="card muted">ยังไม่มีวิชาให้จัดการงาน ไปที่เมนู "เพิ่มรายวิชา" หรือ "จัดการวิชา" เพื่อเพิ่มวิชาก่อน</p>

  const info = task ? taskInfo(task, null) : null

  return (
    <>
      <section className="card">
        <label>เลือกวิชา / หมู่เรียน (งานแล็บแยกตามหมู่)
          <select value={sid} onChange={e => pick(e.target.value)}>
            {sections.map(s => <option key={s.id} value={s.id}>{s.courses.code} {s.courses.name ?? ''} · ภาค {s.term} · กลุ่ม {s.group_no}</option>)}
          </select>
        </label>
        {msg && <p className="err">{msg}</p>}
        {note && <p className="ok">{note}</p>}
        <div className="res-tools">
          <div className="tabs">
            <button type="button" className={'tab' + (tab === 'grade' ? ' on' : '')} onClick={() => setTab('grade')}>ตรวจงาน</button>
            <button type="button" className={'tab' + (tab === 'summary' ? ' on' : '')} onClick={() => setTab('summary')}>สรุปคะแนน</button>
            <button type="button" className={'tab' + (tab === 'manage' ? ' on' : '')} onClick={() => setTab('manage')}>จัดการงาน / กำหนดส่ง</button>
          </div>
          <button className="secondary" disabled={!tasks.length} onClick={doExport}><Icon name="download" size={18} /> ส่งออก Excel</button>
        </div>
      </section>

      {!loaded && <p className="muted">กำลังโหลดข้อมูล…</p>}

      {loaded && tab === 'manage' && (
        <>
          <section className="card">
            <h3>เพิ่มงาน</h3>
            <div className="res-opts">
              <label className="inline">จำนวนงานที่สร้าง
                <input type="number" min="1" max="30" value={nf.count} onChange={e => setNf({ ...nf, count: e.target.value })} />
              </label>
              <label className="inline">คะแนนต่องาน
                <input type="number" min="0" step="0.5" value={nf.points} onChange={e => setNf({ ...nf, points: e.target.value })} />
              </label>
              <label className="inline">กำหนดส่ง (ไม่บังคับ)
                <input type="datetime-local" value={nf.due} onChange={e => setNf({ ...nf, due: e.target.value })} />
              </label>
              <button className="smallbtn" disabled={busy} onClick={addTasks}><Icon name="plus" size={16} /> สร้างงาน</button>
            </div>
            <p className="muted">ระบบตั้งชื่อ "งานที่ N" ให้ต่อจากงานล่าสุด แล้วแก้ชื่อ คะแนน และกำหนดส่งรายชิ้นได้ด้านล่าง</p>
          </section>
          <section className="card">
            <h3>งานทั้งหมด ({tasks.length}) · คะแนนเต็มรวม {tasks.reduce((s, t) => s + +t.points, 0)}</h3>
            {tasks.length === 0 && <p className="muted">ยังไม่มีงาน กดสร้างงานด้านบนได้เลย (เช่น 8 งาน)</p>}
            {tasks.map(t => <TaskRow key={t.id} task={t} onSave={saveTask} onDelete={deleteTask} />)}
          </section>
        </>
      )}

      {loaded && tab === 'grade' && (
        tasks.length === 0
          ? <p className="card muted">ยังไม่มีงานของหมู่นี้ ไปที่แท็บ "จัดการงาน / กำหนดส่ง" เพื่อสร้างงานก่อน</p>
          : <section className="card">
              <div className="taskchips">
                {tasks.map(t => {
                  const done = students.filter(s => results.has(`${t.id}|${s.code}`)).length
                  return (
                    <button key={t.id} type="button" title={taskLabel(t)} className={'chip' + (t.id === selTask ? ' on' : '')} onClick={() => { setSelTask(t.id); setPicked(new Set()) }}>
                      งานที่ {t.seq}<small>{done}/{students.length}</small>
                    </button>
                  )
                })}
              </div>
              {task && (
                <>
                  <h3>{taskLabel(task)} <span className="muted">({+task.points} คะแนน)</span></h3>
                  {task.description && <p className="taskdesc">{task.description}</p>}
                  <p className="muted">{task.due_at ? `กำหนดส่ง ${fmtDate(task.due_at)}` : 'ไม่ได้ตั้งกำหนดส่ง'}{info?.key === 'overdue' ? ' · เลยกำหนดแล้ว' : ''}</p>
                  <div className="statusrow">
                    <span className="badge2 pass">ผ่าน {counts.pass}</span>
                    <span className="badge2 risk">แก้ไข {counts.revise}</span>
                    <span className="badge2 fail">ไม่ส่ง {counts.missing}</span>
                    <span className="badge2 ok">ยังไม่ตรวจ {counts.pending}</span>
                  </div>

                  <div className="bulkbar">
                    <label className="check"><input type="checkbox" checked={allPicked} onChange={toggleAll} /> เลือกทั้งหมด</label>
                    <span className="muted">ตั้งสถานะให้ที่เลือก ({picked.size} คน):</span>
                    {STATUSES.map(s => <button key={s} className={'stbtn ' + s} disabled={!picked.size} onClick={() => bulk(s)}>{RESULT_LABEL[s]}</button>)}
                    <button className="stbtn clear" disabled={!picked.size} onClick={() => bulk(null)}>ล้าง</button>
                    <label className="check"><input type="checkbox" checked={onlyPending} onChange={e => setOnlyPending(e.target.checked)} /> เฉพาะที่ยังไม่ตรวจ</label>
                  </div>

                  <div className="gradelist">
                    {rowsView.map(s => {
                      const r = results.get(`${task.id}|${s.code}`)
                      return (
                        <div key={s.code} className={'graderow' + (r ? ' ' + r.status : '')}>
                          <input type="checkbox" checked={picked.has(s.code)} onChange={() => togglePick(s.code)} aria-label={`เลือก ${s.name}`} />
                          <span className="gcode">{s.code}</span>
                          <span className="gname">{s.name}</span>
                          <span className="gbtns">
                            {STATUSES.map(st => (
                              <button key={st} type="button" className={'stbtn ' + st + (r?.status === st ? ' on' : '')}
                                onClick={() => applyStatus(task, [s.code], r?.status === st ? null : st, r?.note)}>{RESULT_LABEL[st]}</button>
                            ))}
                          </span>
                          {r?.status === 'revise' && <NoteInput value={r.note} onSave={v => applyStatus(task, [s.code], 'revise', v)} />}
                        </div>
                      )
                    })}
                    {rowsView.length === 0 && <p className="muted">ไม่มีรายชื่อที่ตรงเงื่อนไข</p>}
                  </div>
                  <p className="muted">กดสถานะซ้ำที่เดิมเพื่อล้างผล (กลับเป็นยังไม่ตรวจ) · ติ๊กเลือกหลายคนแล้วกดสถานะด้านบน เหมาะกับการตรวจทีละกลุ่ม</p>
                </>
              )}
            </section>
      )}

      {loaded && tab === 'summary' && (
        tasks.length === 0
          ? <p className="card muted">ยังไม่มีงานของหมู่นี้</p>
          : <section className="card">
              <div className="tablewrap">
                <table className="restable">
                  <thead>
                    <tr>
                      <th className="sticky c1">รหัส</th><th className="sticky c2">ชื่อ-สกุล</th>
                      {tasks.map(t => <th key={t.id} title={taskLabel(t)}>งาน {t.seq}<br /><small>{+t.points} คะแนน</small></th>)}
                      <th>ผ่าน</th><th>แก้ไข</th><th>ไม่ส่ง</th><th>ยังไม่ตรวจ</th><th>คะแนน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map(s => {
                      const sc = scoreOf(tasks, results, s.code)
                      return (
                        <tr key={s.code}>
                          <td className="sticky c1">{s.code}</td><td className="sticky c2">{s.name}</td>
                          {tasks.map(t => {
                            const r = results.get(`${t.id}|${s.code}`)
                            return <td key={t.id} className={'cell ' + (r ? { pass: 'present', revise: 'late', missing: 'absent' }[r.status] : 'none')} title={r?.note ?? ''}>{r ? RESULT_LABEL[r.status] : ''}</td>
                          })}
                          <td>{sc.counts.pass}</td><td>{sc.counts.revise}</td><td>{sc.counts.missing}</td><td>{sc.counts.pending}</td>
                          <td className="pct">{sc.score}/{sc.max}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="muted">คะแนน = ผลรวมคะแนนของงานที่ "ผ่าน" · วางเมาส์บนช่อง "แก้ไข" เพื่อดูหมายเหตุ</p>
            </section>
      )}
    </>
  )
}
