
import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './routes/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import PageState from './components/shared/PageState';
import { ROLES } from './lib/constants';
import NotFound from './pages/shared/NotFound';
import ChatbotWidget from './components/shared/ChatbotWidget';

// Route-level code splitting keeps the initial JS bundle small and loads heavy pages on demand.
const Home = lazy(() => import('./pages/public/Home'));
const EnquiryForm = lazy(() => import('./pages/public/EnquiryForm'));
const Login = lazy(() => import('./pages/public/Login'));
const Register = lazy(() => import('./pages/public/Register'));

const Dashboard = lazy(() => import('./pages/learner/Dashboard'));
const Book = lazy(() => import('./pages/learner/Book'));
const MyLessons = lazy(() => import('./pages/learner/MyLessons'));
const Reschedule = lazy(() => import('./pages/learner/Reschedule'));
const Notifications = lazy(() => import('./pages/learner/Notifications'));
const Profile = lazy(() => import('./pages/learner/Profile'));
const EnrolForm = lazy(() => import('./pages/learner/EnrolForm'));
const Courses = lazy(() => import('./pages/learner/Courses'));
const CourseCheckout = lazy(() => import('./pages/learner/CourseCheckout'));
const Payments = lazy(() => import('./pages/learner/Payments'));
const Invoice = lazy(() => import('./pages/learner/Invoice'));
const Licence = lazy(() => import('./pages/learner/Licence'));
const Progress = lazy(() => import('./pages/learner/Progress'));
const PracticeTest = lazy(() => import('./pages/learner/PracticeTest'));

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const Schedule = lazy(() => import('./pages/admin/Schedule'));
const Enquiries = lazy(() => import('./pages/admin/Enquiries'));
const Learners = lazy(() => import('./pages/admin/Learners'));
const AdminCourses = lazy(() => import('./pages/admin/AdminCourses'));
const Instructors = lazy(() => import('./pages/admin/Instructors'));
const LeaveRequests = lazy(() => import('./pages/admin/LeaveRequests'));
const Vehicles = lazy(() => import('./pages/admin/Vehicles'));
const AdminLicence = lazy(() => import('./pages/admin/AdminLicence'));
const AdminPayments = lazy(() => import('./pages/admin/AdminPayments'));

const InstructorHome = lazy(() => import('./pages/instructor/InstructorHome'));
const InstructorLessons = lazy(() => import('./pages/instructor/InstructorLessons'));
const InstructorLeave = lazy(() => import('./pages/instructor/InstructorLeave'));

const ParentDashboard = lazy(() => import('./pages/parent/ParentDashboard'));
const ParentLearnerDetail = lazy(() => import('./pages/parent/ParentLearnerDetail'));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageState loading />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/enquiry" element={<EnquiryForm />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            <Route element={<ProtectedRoute roles={[ROLES.learner]} />}>
              <Route element={<AppLayout />}>
                <Route path="/learner/dashboard" element={<Dashboard />} />
                <Route path="/learner/book" element={<Book />} />
                <Route path="/learner/my-lessons" element={<MyLessons />} />
                <Route path="/learner/reschedule" element={<Reschedule />} />
                <Route path="/learner/notifications" element={<Notifications />} />
                <Route path="/learner/profile" element={<Profile />} />
                <Route path="/learner/enrol" element={<EnrolForm />} />
                <Route path="/learner/courses" element={<Courses />} />
                <Route path="/learner/checkout/:courseId" element={<CourseCheckout />} />
                <Route path="/learner/payments" element={<Payments />} />
                <Route path="/learner/invoice/:paymentId" element={<Invoice />} />
                <Route path="/learner/licence" element={<Licence />} />
                <Route path="/learner/progress" element={<Progress />} />
                <Route path="/learner/practice-test" element={<PracticeTest />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={[ROLES.admin]} />}>
              <Route element={<AppLayout />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/schedule" element={<Schedule />} />
                <Route path="/admin/enquiries" element={<Enquiries />} />
                <Route path="/admin/learners" element={<Learners />} />
                <Route path="/admin/courses" element={<AdminCourses />} />
                <Route path="/admin/instructors" element={<Instructors />} />
                <Route path="/admin/leave-requests" element={<LeaveRequests />} />
                <Route path="/admin/vehicles" element={<Vehicles />} />
                <Route path="/admin/licence" element={<AdminLicence />} />
                <Route path="/admin/payments" element={<AdminPayments />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={[ROLES.instructor]} />}>
              <Route element={<AppLayout />}>
                <Route path="/instructor" element={<InstructorHome />} />
                <Route path="/instructor/lessons" element={<InstructorLessons />} />
                <Route path="/instructor/leave" element={<InstructorLeave />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={[ROLES.parent]} />}>
              <Route element={<AppLayout />}>
                <Route path="/parent" element={<ParentDashboard />} />
                <Route path="/parent/learner/:learnerId" element={<ParentLearnerDetail />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        <ChatbotWidget />
      </BrowserRouter>
    </AuthProvider>
  );
}
