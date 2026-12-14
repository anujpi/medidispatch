import { Outlet, Route, Routes } from 'react-router'
import { CasesPage } from './control/CasesPage'
import { ControlShell } from './control/ControlShell'
import { FleetPage } from './control/FleetPage'
import { HospitalsPage } from './control/HospitalsPage'
import { LivePage } from './control/LivePage'
import { RoadsPage } from './control/RoadsPage'
import { CrewPage } from './pages/CrewPage'
import { HospitalPage } from './pages/HospitalPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PatientFilePage } from './pages/PatientFilePage'
import { PatientPage } from './pages/PatientPage'
import { LoginPage } from './pages/LoginPage'
import { RequireLogin } from './components/RequireLogin'
import { useSideTheme } from './components/appearance'
import { AddPersonPage } from './member/AddPersonPage'
import { ChatPage } from './member/ChatPage'
import { AddReadingPage } from './member/AddReadingPage'
import { CountdownPage } from './member/CountdownPage'
import { EmergencyPage } from './member/EmergencyPage'
import { SettingsPage } from './member/SettingsPage'
import { RecordPage } from './member/RecordPage'
import { PeopleTab } from './member/PeopleTab'
import { PersonPage } from './member/PersonPage'
import { VitalsPage } from './member/VitalsPage'
import { WidgetsPreviewPage } from './pages/WidgetsPreviewPage'
import { AboutPage } from './pages/welcome/AboutPage'
import { BandPage } from './pages/welcome/BandPage'
import { PeoplePage } from './pages/welcome/PeoplePage'

/**
 * Address -> page. The four apps share this one web app; each has its own address. Every page but /login needs a
 * sign-in ({@link RequireLogin}); which hospital, unit or patient is still chosen by the id in the address (SEC2
 * will check it against the person's role).
 */
// member screens read at a larger size than the dense staff screens (older members); adds no box of its own
function MemberType() {
  return <div className="member-type"><Outlet /></div>
}

export function AppRoutes() {
  useSideTheme()
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {import.meta.env.DEV && <Route path="/dev/widgets" element={<WidgetsPreviewPage />} />}
      <Route element={<RequireLogin />}>
        <Route path="/control" element={<ControlShell />}>
          <Route index element={<LivePage />} />
          <Route path="cases" element={<CasesPage />} />
          <Route path="patients/:patientId" element={<CasesPage />} />
          <Route path="fleet" element={<FleetPage />} />
          <Route path="hospitals" element={<HospitalsPage />} />
          <Route path="roads" element={<RoadsPage />} />
        </Route>
        <Route path="/hospital/:facilityId" element={<HospitalPage />} />
        <Route path="/hospital/:facilityId/patients/:patientId" element={<PatientFilePage />} />
        <Route path="/crew/:unitId" element={<CrewPage />} />
        <Route element={<MemberType />}>
        <Route path="/patient/:patientId" element={<PatientPage />} />
        <Route path="/patient/:patientId/settings" element={<SettingsPage />} />
        <Route path="/patient/:patientId/record" element={<RecordPage />} />
        <Route path="/patient/:patientId/sos" element={<CountdownPage />} />
        <Route path="/patient/:patientId/help" element={<EmergencyPage />} />
        <Route path="/patient/:patientId/help/chat" element={<ChatPage />} />
        <Route path="/patient/:patientId/vitals" element={<VitalsPage />} />
        <Route path="/patient/:patientId/vitals/add" element={<AddReadingPage />} />
        <Route path="/patient/:patientId/people" element={<PeopleTab />} />
        <Route path="/patient/:patientId/people/add" element={<AddPersonPage />} />
        <Route path="/patient/:patientId/people/:personId" element={<PersonPage />} />
        <Route path="/patient/:patientId/people/:personId/chat" element={<ChatPage />} />
        </Route>
        <Route path="/welcome/about" element={<AboutPage />} />
        <Route path="/welcome/band" element={<BandPage />} />
        <Route path="/welcome/people" element={<PeoplePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
