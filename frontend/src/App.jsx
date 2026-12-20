import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
const Register = lazy(() => import('./pages/Register.jsx'))
import ChatWidget from './components/ChatWidget.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'

const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx'))
const AdminComplaints = lazy(() => import('./pages/AdminComplaints.jsx'))
const AdminComplaintDetail = lazy(() => import('./pages/AdminComplaintDetail.jsx'))
const AdminCommittees = lazy(() => import('./pages/AdminCommittees.jsx'))
const AdminUsers = lazy(() => import('./pages/AdminUsers.jsx'))
const AdminReports = lazy(() => import('./pages/AdminReports.jsx'))
const AdminSettings = lazy(() => import('./pages/AdminSettings.jsx'))

const CommitteeDashboard = lazy(() => import('./pages/CommitteeDashboard.jsx'))
const CommitteeHistory = lazy(() => import('./pages/CommitteeHistory.jsx'))
const CommitteeGuidelines = lazy(() => import('./pages/CommitteeGuidelines.jsx'))
const CommitteeProfile = lazy(() => import('./pages/CommitteeProfile.jsx'))

const HodDashboard = lazy(() => import('./pages/HodDashboard.jsx'))
const HodDepartmentCases = lazy(() => import('./pages/HodDepartmentCases.jsx'))
const HodCaseDetail = lazy(() => import('./pages/HodCaseDetail.jsx'))

const StudentDashboard = lazy(() => import('./pages/StudentDashboard.jsx'))
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard.jsx'))

const UserProfile = lazy(() => import('./pages/UserProfile.jsx'))
const UserReports = lazy(() => import('./pages/UserReports.jsx'))
const UserReportDetail = lazy(() => import('./pages/UserReportDetail.jsx'))
const UserFileReport = lazy(() => import('./pages/UserFileReport.jsx'))
const UserSettings = lazy(() => import('./pages/UserSettings.jsx'))

const NotFound = lazy(() => import('./pages/NotFound.jsx'))

// Investigation tools: complainant inbox + public witness statement page
const UserMessages = lazy(() => import('./pages/UserMessages.jsx'))
const WitnessStatement = lazy(() => import('./pages/WitnessStatement.jsx'))
const RespondentDefence = lazy(() => import('./pages/RespondentDefence.jsx'))
const AnonymousFollowUp = lazy(() => import('./pages/AnonymousFollowUp.jsx'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'))

// Case assignment to registered committee-member accounts
const AdminCommitteeMembers = lazy(() => import('./pages/AdminCommitteeMembers.jsx'))
const CommitteeAssignedCases = lazy(() => import('./pages/CommitteeAssignedCases.jsx'))

// Department-wise cases (admin)
const AdminDepartmentCases = lazy(() => import('./pages/AdminDepartmentCases.jsx'))

// AI-suggested solution reviewed by 3 committee members
const CommitteeReviews = lazy(() => import('./pages/CommitteeReviews.jsx'))
const CommitteeMyCommittees = lazy(() => import('./pages/CommitteeMyCommittees.jsx'))

// Vice Chancellor — high-profile (sensitive) cases are forwarded automatically
const VcDashboard = lazy(() => import('./pages/VcDashboard.jsx'))
const SeniorCases = lazy(() => import('./pages/SeniorCases.jsx'))
const SeniorCaseDetail = lazy(() => import('./pages/SeniorCaseDetail.jsx'))

/** Old Registrar-office case links open the case in the Registrar's console. */
function RegistrarCaseRedirect() {
  const { id } = useParams()
  return <Navigate to={`/admin/complaints/${id}`} replace />
}

function App() {
  return (
    <>
      <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading…</div>}>
      <Routes>
        {/* Public */}
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Registrar — administers HRS UOK (committees, cases, users, settings) */}
        <Route path="/admin" element={<ProtectedRoute roles={["Registrar"]}><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/dashboard" element={<ProtectedRoute roles={["Registrar"]}><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/complaints" element={<ProtectedRoute roles={["Registrar"]}><AdminComplaints /></ProtectedRoute>} />
        <Route path="/admin/complaints/:id" element={<ProtectedRoute roles={["Registrar"]}><AdminComplaintDetail /></ProtectedRoute>} />
        <Route path="/admin/committees" element={<ProtectedRoute roles={["Registrar"]}><AdminCommittees /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute roles={["Registrar"]}><AdminUsers /></ProtectedRoute>} />
        <Route path="/admin/reports" element={<ProtectedRoute roles={["Registrar"]}><AdminReports /></ProtectedRoute>} />
        <Route path="/admin/settings" element={<ProtectedRoute roles={["Registrar"]}><AdminSettings /></ProtectedRoute>} />

        {/* Committee */}
        <Route path="/committee" element={<ProtectedRoute roles={["Committee member"]}><CommitteeDashboard /></ProtectedRoute>} />
        <Route path="/committee/dashboard" element={<ProtectedRoute roles={["Committee member"]}><CommitteeDashboard /></ProtectedRoute>} />
        <Route path="/committee/history" element={<ProtectedRoute roles={["Committee member"]}><CommitteeHistory /></ProtectedRoute>} />
        <Route path="/committee/guidelines" element={<ProtectedRoute roles={["Committee member"]}><CommitteeGuidelines /></ProtectedRoute>} />
        <Route path="/committee/profile" element={<ProtectedRoute roles={["Committee member"]}><CommitteeProfile /></ProtectedRoute>} />

        {/* HOD — read-only oversight of their own department's cases */}
        <Route path="/hod" element={<ProtectedRoute roles={["HOD"]}><HodDashboard /></ProtectedRoute>} />
        <Route path="/hod/cases" element={<ProtectedRoute roles={["HOD"]}><HodDepartmentCases /></ProtectedRoute>} />
        <Route path="/hod/cases/:id" element={<ProtectedRoute roles={["HOD"]}><HodCaseDetail /></ProtectedRoute>} />

        {/* Student dashboard */}
        <Route path="/student" element={<ProtectedRoute roles={["Student"]}><StudentDashboard /></ProtectedRoute>} />

        {/* Faculty (teacher) dashboard */}
        <Route path="/faculty" element={<ProtectedRoute roles={["Faculty"]}><TeacherDashboard /></ProtectedRoute>} />

        {/* Student / Faculty / HOD / Staff (shared reporting tools) */}
        <Route path="/profile" element={<ProtectedRoute><UserProfile /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute><UserReports /></ProtectedRoute>} />
        <Route path="/reports/:id" element={<ProtectedRoute><UserReportDetail /></ProtectedRoute>} />
        <Route path="/file-report" element={<ProtectedRoute><UserFileReport /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><UserSettings /></ProtectedRoute>} />

        {/* Registered committee members + cases assigned to them personally */}
        <Route path="/admin/committee-members" element={<ProtectedRoute roles={["Registrar"]}><AdminCommitteeMembers /></ProtectedRoute>} />
        <Route path="/committee/assigned" element={<ProtectedRoute roles={["Committee member"]}><CommitteeAssignedCases /></ProtectedRoute>} />

        {/* Department-wise cases */}
        <Route path="/admin/departments" element={<ProtectedRoute roles={["Registrar"]}><AdminDepartmentCases /></ProtectedRoute>} />

        {/* Committee review of the AI-suggested solution (agree / disagree) */}
        <Route path="/committee/reviews" element={<ProtectedRoute roles={["Committee member"]}><CommitteeReviews /></ProtectedRoute>} />
        <Route path="/committee/committees" element={<ProtectedRoute roles={["Committee member"]}><CommitteeMyCommittees /></ProtectedRoute>} />

        {/* Messages from the inquiry committee (complainant inbox) */}
        <Route path="/messages" element={<ProtectedRoute><UserMessages /></ProtectedRoute>} />

        {/* Vice Chancellor */}
        <Route path="/vc" element={<ProtectedRoute roles={["Vice Chancellor"]}><VcDashboard /></ProtectedRoute>} />
        <Route path="/vc/cases" element={<ProtectedRoute roles={["Vice Chancellor"]}><SeniorCases /></ProtectedRoute>} />
        <Route path="/vc/cases/:id" element={<ProtectedRoute roles={["Vice Chancellor"]}><SeniorCaseDetail /></ProtectedRoute>} />

        {/* The Registrar administers HRS from the console above (/admin). Old links go there. */}
        <Route path="/registrar" element={<Navigate to="/admin" replace />} />
        <Route path="/registrar/cases" element={<Navigate to="/admin/complaints" replace />} />
        <Route path="/registrar/cases/:id" element={<RegistrarCaseRedirect />} />

        {/* Public: a witness opens the private link a committee member sent them */}
        <Route path="/witness/:token" element={<WitnessStatement />} />
        {/* Public: the respondent reads the statement of charges and sends a written defence (HEC §8.4) */}
        <Route path="/respond/:token" element={<RespondentDefence />} />
        <Route path="/follow-up" element={<AnonymousFollowUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Fallback */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      <ChatWidget />
    </>
  )
}

export default App
