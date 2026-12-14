# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Members (patients), any age.** Anyone in Bangalore who wears a paired band or types readings by hand: young
  people with asthma, working adults with blood pressure, people in their 70s living alone. The same account type is
  used by families. They open the app rarely when well (a glance at Home, typing a sugar reading, checking a parent)
  and urgently when not (holding for help, watching the ambulance come, messaging the crew).
- **Families (a member's "people").** Members connected to another member; they see that person's vitals, get an
  alert when they ask for help, and can join the case chat.
- Staff faces exist (control room, ambulance crew, hospital) but are out of scope for this makeover.

## Product Purpose
Help that comes before you call. A band (or typed readings) is scored with NEWS2; when someone gets worse, the
nearest suitable unit is sent automatically, the family is told, and the receiving hospital sees the patient coming.
A member can also hold one button to ask for help. Success: help is on its way within seconds, and the member and
family always know who is coming and when.

## Positioning
Dispatch starts from the vitals, not from a phone call. The member app is the calm daily companion and, in an
emergency, a ride-app style "help is coming" screen with a live ambulance, the crew's name and a chat.

## Operating Context
Phones first (Android and iPhone, often older and slower), also a laptop Home at 900 px and up. Used at home, in
bed, in an emergency with shaking hands, sometimes outdoors in sunlight. India: +91 numbers, 108 as the emergency
number, English for now.

## Capabilities and Constraints
- Screens in scope: landing page, sign-in, sign-up (about you, band, people), Home (phone and laptop), Vitals and Add
  a reading, My people and a person, Settings, hold-for-help countdown, Help is coming (map + bottom sheet), case
  chat.
- React 19 + Vite + TypeScript, CSS Modules with design tokens (web/src/styles/tokens.css), no Tailwind/shadcn/
  framer-motion; Leaflet maps on Esri tiles; lucide-react icons.
- The name "MediDispatch" is being replaced (user, 2026-12-12); the new name is undecided. Java package names stay.
- Simulation only, synthetic data: the app must say "call 108" for a real emergency.

## Brand Commitments
- Warm, caring, hopeful; never a government look, never "looks like AI" (user cut gradient headline words, "Live"
  chips and stat rows from the landing page).
- Red is reserved for help and danger.
- Small purposeful micro-animations, always off under prefers-reduced-motion.
- New UI is shown in a Claude design canvas and approved before it is built; 21st.dev is searched first for parts.

## Evidence on Hand
- Synthetic Bangalore city: 60 patients, 110 units, 6 hospitals, 4 clinics (made-up names at real neighbourhoods).
- Screenshots in docs/screenshots/. No real users, testimonials, partners or approved band brands: never invent them.

## Product Principles
1. In an emergency, one obvious action and one obvious answer ("who is coming, how long").
2. Calm by default: a well member sees reassurance, not a dashboard.
3. Every age can use it: big targets, plain words, nothing hidden behind gestures alone.
4. Honest: say what is a demo, never promise help the system has not sent.

## Accessibility & Inclusion
WCAG 2.1 AA; large touch targets for shaky hands; works with reduced motion; readable in sunlight; colour never the
only signal (the vitals already pair colour with words).
