import { Outlet, Route, Routes } from 'react-router'
import { ControlRoomPage } from './pages/ControlRoomPage'
import { CrewPage } from './pages/CrewPage'
import { HospitalPage } from './pages/HospitalPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PatientFilePage } from './pages/PatientFilePage'
import { PatientPage } from './pages/PatientPage'
import { LoginPage } from './pages/LoginPage'
import { RequireLogin } from './components/RequireLogin'
import { AddPersonPage } from './member/AddPersonPage'
import { ChatPage } from './member/ChatPage'
import { AddReadingPage } from './member/AddReadingPage'
import { CountdownPage } from './member/CountdownPage'
import { EmergencyPage } from './member/EmergencyPage'
import { SettingsPage } from './member/SettingsPage'
import { PeopleTab } from './member/PeopleTab'
import { PersonPage } from './member/PersonPage'
import { VitalsPage } from './member/VitalsPage'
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
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireLogin />}>
        <Route path="/control" element={<ControlRoomPage />} />
        <Route path="/control/patients/:patientId" element={<PatientFilePage />} />
        <Route path="/hospital/:facilityId" element={<HospitalPage />} />
        <Route path="/hospital/:facilityId/patients/:patientId" element={<PatientFilePage />} />
        <Route path="/crew/:unitId" element={<CrewPage />} />
        <Route element={<MemberType />}>
        <Route path="/patient/:patientId" element={<PatientPage />} />
        <Route path="/patient/:patientId/settings" element={<SettingsPage />} />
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
