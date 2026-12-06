import { Phone, Plus } from 'lucide-react'
import { Link } from 'react-router'
import type { Person, PersonRecord } from '../api/people'
import type { ReadingInfo, SleepInfo } from '../api/readings'
import type { Contact, HelpInfo, VitalsReading } from '../api/types'
import { initials } from './initials'
import member from './member.module.css'
import { KIND_NAMES, MOODS, UNITS, verdict } from './readingVerdict'
import { Chart } from './VitalsPage'

/*
 * The extra cards Home shows on a laptop (design board D1): who we call, what the crew will see, the week's blood
 * sugar and sleep, and what happened today. Hidden on a phone, where Home stays short.
 */

const dayKey = (d: Date) => d.toLocaleDateString('en-CA')
const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const first = (name: string) => name.split(' ')[0]

/** The emergency contact, with a Call button. */
export function ContactCard({ contact }: { contact: Contact | null }) {
  if (!contact) return null
  return (
    <section className={member.deskCard} aria-labelledby="contact-title">
      <div className={member.contact}>
        <span className={member.avatar} aria-hidden="true">{initials(contact.name)}</span>
        <div>
          <span className={member.deskLabel} id="contact-title">If you need help we call</span>
          <b>{contact.name}</b>
          <span className={member.deskNote}>{contact.phone}</span>
        </div>
        <a className={member.call} href={`tel:${contact.phone.replace(/\s/g, '')}`}>
          <Phone size={14} aria-hidden="true" /> Call
        </a>
      </div>
    </section>
  )
}

/** Blood group, allergies, conditions and medicines: what the crew reads on the way. */
export function CrewCard({ record, patientId }: { record: PersonRecord | null; patientId: string }) {
  const groups: { label: string; tags: string[]; warn?: boolean }[] = record ? [
    { label: 'Blood group', tags: record.bloodGroup ? [record.bloodGroup] : [] },
    { label: 'Allergies', warn: true,
      tags: record.allergies.map((a) => (a.reaction ? `${a.substance} · ${a.reaction}` : a.substance)) },
    { label: 'Conditions', tags: record.conditions.map((c) => (c.sinceYear ? `${c.name} · since ${c.sinceYear}` : c.name)) },
    { label: 'Medicines',
      tags: record.medicines.map((m) => [m.name, m.dose, m.howOften].filter((x) => x).join(' · ')) },
  ].filter((g) => g.tags.length > 0) : []
  return (
    <section className={member.deskCard} aria-labelledby="crew-title">
      <div className={member.deskHead}>
        <h2 id="crew-title">What the crew will see</h2>
        <Link viewTransition className={member.more} to={`/patient/${encodeURIComponent(patientId)}/settings`}>Edit</Link>
      </div>
      {groups.length === 0 && (
        <span className={member.deskNote}>Nothing on your record yet. The crew will only see your name and age.</span>
      )}
      {groups.map((g) => (
        <div key={g.label} className={member.tagGroup}>
          <span className={member.deskLabel}>{g.label}</span>
          <ul>{g.tags.map((t) => <li key={t} className={g.warn ? member.tagWarn : member.tag}>{t}</li>)}</ul>
        </div>
      ))}
    </section>
  )
}

/** The week's blood sugar (the Vitals chart), or a way to add the first one. */
export function SugarWeek({ readings, patientId }: { readings: ReadingInfo[]; patientId: string }) {
  if (readings.some((r) => r.kind === 'BLOOD_SUGAR')) return <Chart kind="BLOOD_SUGAR" readings={readings} />
  return (
    <Link viewTransition className={member.deskCard} to={`/patient/${encodeURIComponent(patientId)}/vitals/add`}>
      <b>No blood sugar this week</b>
      <span className={member.more}><Plus size={14} aria-hidden="true" /> Add one</span>
    </Link>
  )
}

const MAX_HOURS = 10

/** One bar per night for the last 7, short nights (under 6 hours) in a warmer colour. */
export function SleepWeek({ sleep }: { sleep: SleepInfo[] }) {
  if (sleep.length === 0) return null
  const nights = [...sleep].sort((a, b) => a.day.localeCompare(b.day)).slice(-7)
  const last = nights[nights.length - 1]
  const average = nights.reduce((sum, n) => sum + n.hours, 0) / nights.length
  return (
    <section className={member.deskCard} aria-labelledby="sleep-title">
      <div className={member.deskHead}>
        <h2 id="sleep-title">Sleep</h2>
        <span className={member.deskNote}>last night {last.hours} h · felt {MOODS[last.quality - 1].toLowerCase()}</span>
      </div>
      <ol className={member.bars} aria-label={`Sleep, last ${nights.length} nights`}>
        {nights.map((n) => (
          <li key={n.day} title={`${n.day}: ${n.hours} h`}>
            <span className={n.hours < 6 ? member.nightShort : member.night}
                  style={{ height: `${Math.min(100, (n.hours / MAX_HOURS) * 100)}%` }} />
            <span className={member.deskLabel}>
              {new Date(`${n.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}
            </span>
          </li>
        ))}
      </ol>
      <span className={member.deskNote}>About {average.toFixed(1)} hours a night.</span>
    </section>
  )
}

interface Line { at: number; time: string; text: string }

/** Today, newest first: readings typed, the sleep check-in, people asking for help, the band's last check-in. */
export function TodayFeed({ readings, sleep, circle, latest, help }: { readings: ReadingInfo[]; sleep: SleepInfo[];
                            circle: Person[]; latest: VitalsReading | null; help: HelpInfo | null }) {
  const now = new Date()
  const today = dayKey(now)
  const lines: Line[] = []
  for (const r of readings) {
    const at = new Date(r.takenAt)
    if (dayKey(at) !== today) continue
    const value = r.second != null ? `${r.value}/${r.second}` : String(r.value)
    const said = verdict(r.kind, r.value, r.second ?? undefined, r.timing ?? undefined).words.split('.')[0]
    lines.push({ at: at.getTime(), time: clock(at), text: `You typed ${KIND_NAMES[r.kind].toLowerCase()} ${value} ${UNITS[r.kind]}. ${said}.` })
  }
  const night = sleep.find((s) => s.day === today)
  if (night) {
    lines.push({ at: 0, time: 'Today', text: `Sleep check-in: ${night.hours} h, felt ${MOODS[night.quality - 1].toLowerCase()}.` })
  }
  if (help) {
    const at = new Date(help.at)
    lines.push({ at: at.getTime(), time: clock(at), text: help.askedForHelp ? 'You asked for help.' : 'Your band called for help.' })
  }
  for (const p of circle) {
    if (!p.help?.askedForHelp) continue
    const at = new Date(p.help.at)
    lines.push({ at: at.getTime(), time: clock(at), text: `${first(p.name)} asked for help.` })
  }
  if (latest) {
    const at = new Date(latest.timeStamp)
    const heart = latest.heartRate != null ? ` Heart ${latest.heartRate}.` : ''
    lines.push({ at: at.getTime(), time: clock(at), text: `Your band checked in.${heart}` })
  }
  lines.sort((a, b) => b.at - a.at)
  return (
    <section className={member.deskCard} aria-labelledby="today-title">
      <h2 id="today-title">Today</h2>
      {lines.length === 0
        ? <span className={member.deskNote}>Nothing yet. Readings you type and calls for help show here.</span>
        : (
          <ul className={member.feed}>
            {lines.map((l) => <li key={`${l.at}${l.text}`}><time>{l.time}</time><span>{l.text}</span></li>)}
          </ul>
        )}
    </section>
  )
}
