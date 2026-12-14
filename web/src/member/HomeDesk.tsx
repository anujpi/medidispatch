import { Phone } from 'lucide-react'
import type { Person, PersonRecord } from '../api/people'
import type { ReadingInfo, SleepInfo } from '../api/readings'
import type { Contact, HelpInfo, VitalsReading } from '../api/types'
import { initials } from './initials'
import member from './member.module.css'
import { KIND_NAMES, MOODS, UNITS, verdict } from './readingVerdict'
import { clockTime } from '../labels'

/*
 * The extra cards Home shows on a laptop (design board D1): who we call, what the crew will see, and what
 * happened today. Hidden on a phone, where Home stays short.
 */

const dayKey = (d: Date) => d.toLocaleDateString('en-CA')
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
export function CrewCard({ record }: { record: PersonRecord | null }) {
  const groups: { label: string; tags: string[]; warn?: boolean }[] = record ? [
    { label: 'Blood group', tags: record.bloodGroup ? [record.bloodGroup] : [] },
    { label: 'Allergies', warn: true,
      tags: record.allergies.map((a) => (a.reaction ? `${a.substance}, ${a.reaction}` : a.substance)) },
    { label: 'Conditions', tags: record.conditions.map((c) => (c.sinceYear ? `${c.name}, since ${c.sinceYear}` : c.name)) },
    { label: 'Medicines',
      tags: record.medicines.map((m) => [m.name, m.dose, m.howOften].filter((x) => x).join(', ')) },
  ].filter((g) => g.tags.length > 0) : []
  return (
    <section className={member.deskCard} aria-labelledby="crew-title">
      <div className={member.deskHead}>
        <h2 id="crew-title">What the crew will see</h2>
      </div>
      <span className={member.deskNote}>The control room keeps this record, so it is right for the crew. Ask them to change it.</span>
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
    lines.push({ at: at.getTime(), time: clockTime(at), text: `You typed ${KIND_NAMES[r.kind].toLowerCase()} ${value} ${UNITS[r.kind]}. ${said}.` })
  }
  const night = sleep.find((s) => s.day === today)
  if (night) {
    lines.push({ at: 0, time: 'Today', text: `Sleep check-in: ${night.hours} h, felt ${MOODS[night.quality - 1].toLowerCase()}.` })
  }
  if (help) {
    const at = new Date(help.at)
    lines.push({ at: at.getTime(), time: clockTime(at), text: help.askedForHelp ? 'You asked for help.' : 'Your band called for help.' })
  }
  for (const p of circle) {
    if (!p.alarm || !p.help) continue
    const at = new Date(p.help.at)
    const text = p.help.askedForHelp ? `${first(p.name)} asked for help.` : `${first(p.name)}'s band raised an alarm.`
    lines.push({ at: at.getTime(), time: clockTime(at), text })
  }
  if (latest) {
    const at = new Date(latest.timeStamp)
    const heart = latest.heartRate != null ? ` Heart ${latest.heartRate}.` : ''
    lines.push({ at: at.getTime(), time: clockTime(at), text: `Your band checked in.${heart}` })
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
