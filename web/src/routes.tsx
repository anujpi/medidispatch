import { Route, Routes } from 'react-router'
import { ControlRoomPage } from './pages/ControlRoomPage'
import { CrewPage } from './pages/CrewPage'
import { HomePage } from './pages/HomePage'
import { HospitalPage } from './pages/HospitalPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PatientFilePage } from './pages/PatientFilePage'
import { PatientPage } from './pages/PatientPage'
import { LoginPage } from './pages/LoginPage'
import { RequireLogin } from './components/RequireLogin'

/**
 * Address -> page. The four apps share this one web app; each has its own address. Every page but /login needs a
 * sign-in ({@link RequireLogin}); which hospital, unit or patient is still chosen by the id in the address (SEC2
 * will check it against the person's role).
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireLogin />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/control" element={<ControlRoomPage />} />
        <Route path="/control/patients/:patientId" element={<PatientFilePage />} />
        <Route path="/hospital/:facilityId" element={<HospitalPage />} />
        <Route path="/hospital/:facilityId/patients/:patientId" element={<PatientFilePage />} />
        <Route path="/crew/:unitId" element={<CrewPage />} />
        <Route path="/patient/:patientId" element={<PatientPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
