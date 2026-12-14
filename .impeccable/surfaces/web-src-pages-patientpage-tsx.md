---
version: 1
slug: "web-src-pages-patientpage-tsx"
primary_target: "web/src/pages/PatientPage.tsx"
related_targets: ["web/src/member","web/src/pages/LandingPage.tsx","web/src/pages/LoginPage.tsx"]
---

# Patient app (member app: phone and laptop) and landing

Scope: every member screen (landing, sign-in, Home phone + laptop, Vitals, Add a reading, My people, a person,
Settings, hold for help, Help is coming, case chat). Mode: Operate (landing: Persuade). Audience: members of any age;
task: glance at how they are, type a reading, check family, ask for help, follow help. Constraint: red only for help;
reduced motion respected; works at 390 px and laptop.

## Direction contract

THESIS: every vital is a living, glowing widget whose motion IS the measurement (the oxygen wave sits at its percent,
the heart line draws itself, help rides a dotted line like a flight). Refuses the pastel card grid of health apps.

OWN-WORLD: near-black ink ground (#0b0b0d) with deep jewel-gradient widgets, each vital its own glow: heart rose,
oxygen deep blue wave, blood pressure violet, temperature amber arc, sugar lime, sleep indigo. White tabular numerals,
small uppercase widget labels, 10.5cqw corner radius, inset hairline edge, pointer tilt and sheen. Help is the only
true red glow.

STORY: open the app and know in one glance you are fine (the rings close, the hub says Well); a number that is off
glows amber with plain words; one held red pill sends help; help appears as a trip widget YOU to the ambulance with
minutes left; family see the same widgets.

FIRST VIEWPORT: phone Home: greeting row (date, name, avatar), the Vitals ring card (heart and sleep stats left,
three rings and a "Well" hub right), a 2x2 widget grid (heart line, oxygen wave, BP violet, temperature arc), the
red Hold-for-help pill above a floating dark tab bar.

FORM: user-pinned: the 21st.dev Glow Widgets (#47634) and Vitals Widget (#47640) worlds, chosen by the user over
four rolled sketches. seed: none (pinned) "yes , this one is nie" / "even this is nice ... we can add this".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
