import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import AppLayout from '../components/layout/AppLayout.jsx'
import Landing from '../pages/Landing.jsx'
import Login from '../pages/Login.jsx'
import NotFound from '../pages/NotFound.jsx'
import { GuestRoute, ProtectedRoute, RoleRoute } from './ProtectedRoute.jsx'
import RoleView from './RoleView.jsx'

const Academics = lazy(() => import('../pages/Academics.jsx'))
const AdminDashboard = lazy(() => import('../pages/AdminDashboard.jsx'))
const AdminProfile = lazy(() => import('../pages/AdminProfile.jsx'))
const Dashboard = lazy(() => import('../pages/Dashboard.jsx'))
const ForgotPassword = lazy(() => import('../pages/ForgotPassword.jsx'))
const GenerateQuestions = lazy(() => import('../pages/GenerateQuestions.jsx'))
const Home = lazy(() => import('../pages/Home.jsx'))
const Materials = lazy(() => import('../pages/Materials.jsx'))
const Profile = lazy(() => import('../pages/Profile.jsx'))
const Register = lazy(() => import('../pages/Register.jsx'))
const SavedQuestions = lazy(() => import('../pages/SavedQuestions.jsx'))
const SharedMaterial = lazy(() => import('../pages/SharedMaterial.jsx'))
const StudyPlanner = lazy(() => import('../pages/StudyPlanner.jsx'))
const SubjectDetails = lazy(() => import('../pages/SubjectDetails.jsx'))
const VerifyEmail = lazy(() => import('../pages/VerifyEmail.jsx'))

function AppRoutes() {
  return (
    <Routes>
      <Route index element={<Landing />} />

      <Route element={<AuthLayout />}>
        <Route element={<GuestRoute />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
        </Route>
        <Route path="verify-email" element={<VerifyEmail />} />
      </Route>

      {/* Public share links: no login, outside the protected layout */}
      <Route path="shared/materials/:token" element={<SharedMaterial />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="dashboard" element={<RoleView admin={<AdminDashboard />} student={<Dashboard />} />} />
          <Route path="profile" element={<RoleView admin={<AdminProfile />} student={<Profile />} />} />
          <Route path="academics" element={<Academics />} />
          <Route path="materials" element={<Materials />} />
          <Route path="generate-questions" element={<GenerateQuestions />} />
          <Route path="saved-questions" element={<SavedQuestions />} />
          <Route path="study-planner" element={<RoleView admin={<Navigate to="/dashboard" replace />} student={<StudyPlanner />} />} />
          <Route path="academics/semesters/:semesterId/subjects/:subjectId" element={<SubjectDetails />} />
          <Route element={<RoleRoute roles={['admin']} />}>
            <Route path="components" element={<Home />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<div className="container"><NotFound /></div>} />
    </Routes>
  )
}

export default AppRoutes
