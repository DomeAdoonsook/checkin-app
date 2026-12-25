import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { taskInfo, scoreOf } from './taskUtils.js'

// งานแล็บของนักศึกษา: ทุกวิชาที่ลงทะเบียน + สถานะ + รายการที่ควรแจ้งเตือน (รีเฟรชทุก 60 วินาที)
export function useStudentTasks(enabled) {
  const [state, setState] = useState({ sections: [], attention: [], loaded: false })

  const load = useCallback(async () => {
    if (!enabled) return
    try {
      const taskQ = cols => supabase.from('lab_tasks').select(cols).order('seq')
      let [en, tk, rs] = await Promise.all([
        supabase.from('enrollments').select('section_id, sections(id, term, group_no, courses(code, name))'),
        taskQ('id, section_id, kind, seq, title, description, points, due_at'),
        supabase.from('task_results').select('task_id, status, note'),
      ])
      if (tk.error) tk = await taskQ('id, section_id, kind, seq, title, points, due_at')   // ยังไม่มีคอลัมน์รายละเอียด
      if (en.error || tk.error || rs.error) throw new Error('tasks unavailable')   // ยังไม่ได้ติดตั้งฐานข้อมูลงานแล็บ
      const mine = new Map((rs.data ?? []).map(r => [r.task_id, r]))
      const now = new Date()
      const sections = [], attention = []
      for (const e of en.data ?? []) {
        const sec = e.sections
        if (!sec) continue
        const tasks = (tk.data ?? []).filter(t => t.section_id === sec.id && t.kind === 'lab')
        if (!tasks.length) continue
        // scoreOf ใช้ Map ของ `${task_id}|${student}` ที่นี่มีแต่ของตัวเอง จึงใช้รหัสว่างเป็นตัวแทน
        const keyed = new Map([...mine].map(([id, r]) => [`${id}|me`, r]))
        const rows = tasks.map(t => ({ task: t, result: mine.get(t.id) ?? null, info: taskInfo(t, mine.get(t.id), now) }))
        for (const r of rows) if (r.info.attention) attention.push({ section: sec, ...r })
        sections.push({ sec, rows, ...scoreOf(tasks, keyed, 'me') })
      }
      // เรียงรายการแจ้งเตือน: เลยกำหนด/ไม่ส่ง/แก้ไขก่อน แล้วค่อยใกล้ครบกำหนด
      const rank = { overdue: 0, missing: 1, revise: 2, soon: 3 }
      attention.sort((a, b) => (rank[a.info.key] ?? 9) - (rank[b.info.key] ?? 9))
      setState({ sections, attention, loaded: true })
    } catch {
      setState({ sections: [], attention: [], loaded: true })
    }
  }, [enabled])

  useEffect(() => {
    load()
    if (!enabled) return
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load, enabled])

  return { ...state, reload: load }
}
