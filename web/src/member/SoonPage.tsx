import { Sparkles } from 'lucide-react'
import { useParams } from 'react-router'
import { MemberShell } from './MemberShell'
import css from './member.module.css'

/** The tabs whose screens come in later steps: Vitals (typed readings with proof) and My people (A2). */
export function SoonPage({ what }: { what: 'vitals' | 'people' }) {
  const { patientId = '' } = useParams()
  const words = what === 'vitals'
    ? { title: 'Vitals', note: 'Typing in a reading (blood sugar, blood pressure) with a photo of the meter as proof comes next.' }
    : { title: 'My people', note: 'Inviting family and friends, and choosing what each of them sees, comes next.' }
  return (
    <MemberShell patientId={patientId}>
      <h1 className={css.title}>{words.title}</h1>
      <section className={css.soon}>
        <Sparkles size={24} aria-hidden="true" />
        <p>{words.note}</p>
      </section>
    </MemberShell>
  )
}
