import { RESULT_LABEL, taskLabel } from './taskUtils.js'
import Icon from './Icon.jsx'

// หน้า "งานแล็บ" ของนักศึกษา: สถานะแต่ละงาน หมายเหตุการแก้ไข กำหนดส่ง และคะแนนรวมต่อวิชา
export default function StudentTasks({ data }) {
  if (!data.loaded) return <p className="muted">กำลังโหลด…</p>
  if (data.sections.length === 0) {
    return <p className="card muted">ยังไม่มีงานแล็บในวิชาที่คุณลงทะเบียน เมื่ออาจารย์สร้างงานและกำหนดส่ง จะแสดงที่นี่</p>
  }
  return (
    <>
      {data.attention.length > 0 && (
        <section className="card alert">
          <b className="withico"><Icon name="bell" size={18} /> ต้องดำเนินการ {data.attention.length} งาน</b>
          {data.attention.map(a => (
            <p key={a.task.id}>
              <b>{a.section.courses.code} {taskLabel(a.task)}</b> — {a.info.label}
              {a.result?.status === 'revise' && a.result.note ? <><br /><span className="muted">หมายเหตุจากอาจารย์: {a.result.note}</span></> : null}
            </p>
          ))}
        </section>
      )}

      {data.sections.map(({ sec, rows, score, max, counts }) => (
        <section className="card termcard" key={sec.id}>
          <div className="termtop">
            <b>{sec.courses.code} {sec.courses.name ?? ''}</b>
            <span className="scorebox">คะแนนงานแล็บ <b>{score}</b>/{max}</span>
          </div>
          <p className="muted">
            ภาค {sec.term} · กลุ่ม {sec.group_no} · ผ่าน {counts.pass} · แก้ไข {counts.revise} · ไม่ส่ง {counts.missing} · ยังไม่ตรวจ {counts.pending}
          </p>
          <div className="mytasks">
            {rows.map(({ task, result, info }) => (
              <div key={task.id} className={'mytask ' + info.tone}>
                <div className="termtop">
                  <b>{taskLabel(task)} <span className="muted">({+task.points} คะแนน)</span></b>
                  <span className={'badge2 ' + info.tone}>{result ? RESULT_LABEL[result.status] : info.key === 'overdue' ? 'เลยกำหนด' : 'ยังไม่ตรวจ'}</span>
                </div>
                {task.description && <p className="taskdesc">{task.description}</p>}
                <p className={info.tone === 'fail' ? 'err' : info.tone === 'risk' ? 'warntext' : 'muted'}>{info.label}</p>
                {result?.status === 'revise' && result.note && <p className="notebox">หมายเหตุ: {result.note}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
