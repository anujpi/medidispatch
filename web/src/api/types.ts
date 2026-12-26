/**
 * The service's JSON, as TypeScript types. Written by hand to match the Java records in dispatch-service
 * (LiveSnapshot, UnitInfo, CaseInfo, ...); a field renamed there must be renamed here.
 * Times are ISO-8601 strings ("2026-11-24T13:05:00Z"); a Java Integer/String that may be null is `| null`.
 */

export type RiskBand = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type ResourceType = 'AMBULANCE_ALS' | 'AMBULANCE_BLS' | 'NURSE' | 'COURIER' | 'DOCTOR'
export type UnitStatus = 'AVAILABLE' | 'ASSIGNED' | 'OFFLINE'
export type TripStatus =
  | 'ASSIGNED' | 'EN_ROUTE' | 'ARRIVED' | 'TRANSPORTING' | 'DONE' | 'CANCELLED' | 'TIMED_OUT' | 'FAILED'
export type TripRole = 'PRIMARY' | 'SUPPORT' | 'BACKUP'
export type CaseStatus =
  | 'MONITORING' | 'ALERTED' | 'RESPONDING' | 'TRANSPORTING' | 'STABILISED' | 'CLOSED' | 'CANCELLED'
export type Capability = 'CARDIAC' | 'STROKE' | 'TRAUMA' | 'PAEDIATRIC'
export type FacilityKind = 'HOSPITAL' | 'CLINIC'
export type Sex = 'FEMALE' | 'MALE' | 'OTHER'
export type Consciousness = 'ALERT' | 'CONFUSED' | 'VOICE' | 'PAIN' | 'UNRESPONSIVE'

export interface Contact {
  name: string
  phone: string
}

/** A unit (ambulance, nurse, doctor) as the live feed and GET /api/units/{id} show it. */
export interface UnitInfo {
  id: string
  type: ResourceType
  status: UnitStatus
  latitude: number
  longitude: number
  lastSeenAt: string | null
  baseId: string | null
  /** who drives it (a nurse or doctor: the person themselves); never their phone, which stays in the service */
  driverName: string | null
}

/** An open case: a patient in trouble. */
export interface CaseInfo {
  id: string
  patientId: string
  status: CaseStatus
  band: RiskBand
  openedAt: string
  latitude: number
  longitude: number
  patientName: string | null
  age: number | null
  sex: Sex | null
  /** the home address as written at sign-up; null when not on record (live feed, or one case for its crew) */
  address: string | null
  /** the patient's own number; null when not on record (same places as the address) */
  phone: string | null
  /** the patient pressed the help button */
  askedForHelp: boolean
  /** the chat holds a message marked urgent (live feed only) */
  urgentMessage: boolean
}

/**
 * What the patient's own phone shows (GET /api/patients/{id}/help): their open case, and the main unit's trip if one
 * was sent. The ETA is to the patient while the unit is coming, to the hospital once they are on the way there.
 */
export interface HelpInfo {
  caseId: string
  status: CaseStatus
  band: RiskBand
  /** the patient pressed the help button for this case */
  askedForHelp: boolean
  unitType: ResourceType | null
  /** that unit's id, shown where a number plate would be */
  unitId: string | null
  tripStatus: TripStatus | null
  etaMinutes: number | null
  hospitalName: string | null
  hospitalPhone: string | null
  /** where that hospital is: the destination once the patient is picked up */
  hospitalLatitude: number | null
  hospitalLongitude: number | null
  /** where help is going (the patient's position) */
  patientLatitude: number
  patientLongitude: number
  /** where the unit is now; null while none is sent */
  unitLatitude: number | null
  unitLongitude: number | null
  /** the driver's first name, only while the unit is on its way to the patient */
  driverName: string | null
  /** the unit's connecting line (rings the crew through a switchboard), only while it is on its way; never a
   *  personal phone, and null if the unit has no line yet */
  connectLine: string | null
  /** set while the main unit, on its way, is out of contact with the control room */
  contactLost: ContactLost | null
  /** the second unit on its way, sent because contact with the main one was lost */
  backup: BackupUnit | null
  at: string
}

/** How contact was lost: no position since the call (NEVER), reporting but not moving (STILL), or gone SILENT. */
export interface ContactLost {
  kind: 'NEVER' | 'STILL' | 'SILENT'
  /** SILENT: when it was last heard; NEVER and STILL: when it was marked */
  since: string
  /** no second unit could be sent */
  noneFree: boolean
}

/** The second unit, as the patient's phone shows it. */
export interface BackupUnit {
  unitId: string
  unitType: ResourceType
  tripStatus: TripStatus
  /** null while it is out of contact too */
  etaMinutes: number | null
  unitLatitude: number | null
  unitLongitude: number | null
  driverName: string | null
  connectLine: string | null
  contactLost: boolean
}

/** What a crew is told about the second unit on its call (GET /api/units/{id}/backup; 204 when there is none). */
export interface CrewBackup {
  unitId: string
  etaMinutes: number | null
}

/** A trip: one unit sent to one case. */
export interface TripInfo {
  id: string
  caseId: string
  unitId: string
  role: TripRole
  status: TripStatus
  assignedAt: string
  hospitalId: string | null
  needs: Capability[]
  /** when the trip last changed status */
  statusSince: string
  /** when the crew was marked as out of contact (silent, or not moving); null while in contact */
  contactLostAt: string | null
}

/** A hospital or clinic. */
export interface FacilityInfo {
  id: string
  name: string
  kind: FacilityKind
  latitude: number
  longitude: number
  capabilities: Capability[]
  accepting: boolean
  phone: string | null
}

/** GET /api/live, event "snapshot": the whole picture, once a second. */
export interface LiveSnapshot {
  at: string
  units: UnitInfo[]
  openCases: CaseInfo[]
  activeTrips: TripInfo[]
  facilities: FacilityInfo[]
}

/** One vitals reading from a patient's wearable. Measurements the device did not take are null. */
export interface VitalsReading {
  patientId: string
  timeStamp: string
  heartRate: number | null
  spo2: number | null
  systolicBp: number | null
  diastolicBp: number | null
  respRate: number | null
  temperature: number | null
  consciousness: Consciousness | null
  /** on supplemental oxygen; missing or null means room air (NEWS2 adds 2 points when true) */
  onOxygen?: boolean | null
}

/** One line of a hospital's pre-alert (GET /api/facilities/{id}/inbound). */
export interface InboundPatient {
  tripId: string
  caseId: string
  patientId: string
  patientName: string | null
  age: number | null
  sex: Sex | null
  band: RiskBand
  needs: Capability[]
  unitId: string
  unitType: ResourceType
  latitude: number
  longitude: number
  distanceKm: number
  etaMinutes: number
  latestVitals: VitalsReading | null
}

/** GET /api/patients/{id}: the patient's record. */
export interface PatientInfo {
  id: string
  latitude: number
  longitude: number
  name: string | null
  age: number | null
  sex: Sex | null
  emergencyContact: Contact | null
}

/** GET /api/route: the way by road, points as [latitude, longitude]. */
export interface RouteInfo {
  seconds: number
  metres: number
  points: [number, number][]
}

/** GET /api/incidents: a jam or closure (speedFactor 0 = closed). */
export interface Incident {
  id: string
  centre: { latitude: number; longitude: number }
  radiusMetres: number
  speedFactor: number
}

/** The body of every error answer (RFC 9457), from the service's ApiErrors. */
export type StaffRole = 'DRIVER' | 'EMT' | 'PARAMEDIC' | 'NURSE' | 'DOCTOR'

/** One person on board a unit. No phone: people reach them through the unit's connecting line. */
export interface StaffMember {
  name: string
  role: StaffRole
  qualification: string | null
}

/** What the control room's hover card shows about a unit (GET /api/units/{id}/card). */
export interface UnitCard {
  id: string
  type: ResourceType
  status: UnitStatus
  latitude: number
  longitude: number
  lastSeenAt: string | null
  baseId: string | null
  baseName: string | null
  vehicleNumber: string | null
  /** the number to call the unit on (a switchboard rings the crew); null until one is given */
  connectLine: string | null
  /** the number the crew signs in with; only the control room is sent it */
  driverPhone?: string | null
  /** the people on board; the driver on file when nobody is listed */
  staff: StaffMember[]
  equipment: string[]
  /** the trip it is on now, or null when free */
  trip: {
    tripId: string
    role: TripRole
    status: TripStatus
    caseId: string
    patientName: string | null
    band: RiskBand | null
    hospitalName: string | null
  } | null
  /** trips given to it since midnight in Bengaluru */
  tripsToday: number
  /** its newest trip in the last 30 days that failed or timed out, or null */
  lastProblem: { status: TripStatus; startedAt: string } | null
}

/** A patient's NEWS2 score on their latest reading (GET /api/patients/{id}/news2; 404 if there is no reading). */
export interface News2Info {
  score: number
  band: RiskBand
  factors: string[]
  spo2Scale: number
  readingAt: string
  /** false for a child (under 16): NEWS2 is an adult score, so score and band mean nothing */
  scored?: boolean
}

/** A patient's medical record (GET /api/patients/{id}/record); empty lists when nothing is recorded. */
export interface MedicalRecordInfo {
  bloodGroup: string | null
  /** a clinician set an oxygen target of 88 to 92% (NEWS2 then scores SpO2 on scale 2) */
  spo2TargetLowered: boolean
  allergies: { substance: string; reaction: string | null }[]
  conditions: { name: string; sinceYear: number | null }[]
  medicines: { name: string; dose: string | null; howOften: string | null }[]
  reports: { title: string; date: string | null; finding: string | null }[]
}

export interface ProblemDetail {
  type?: string
  title?: string
  status?: number
  detail?: string
  instance?: string
  /** why a 401/403 happened (SIGN_IN, SIGN_IN_ENDED, CONTROL_ROOM_ONLY, NOT_YOUR_HOSPITAL, NOT_YOUR_UNIT, NOT_YOUR_PATIENT) */
  reason?: string
}
