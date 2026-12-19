import { BrowserRouter, Routes, Route } from 'react-router-dom';

import Home from './pages/public/Home';
import EnquiryForm from './pages/public/EnquiryForm';
import Dashboard from './pages/learner/Dashboard';
import Profile from './pages/learner/Profile';
import EnrolForm from './pages/learner/EnrolForm';
import Courses from './pages/learner/Courses';
import CourseCheckout from './pages/learner/CourseCheckout';
import Payments from './pages/learner/Payments';
import Invoice from './pages/learner/Invoice';
import Licence from './pages/learner/Licence';
import Progress from './pages/learner/Progress';
import PracticeTest from './pages/learner/PracticeTest';
import ChatbotWidget from './components/shared/ChatbotWidget';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/enquiry" element={<EnquiryForm />} />

        <Route path="/learner/dashboard" element={<Dashboard />} />
        <Route path="/learner/profile" element={<Profile />} />
        <Route path="/learner/enrol" element={<EnrolForm />} />
        <Route path="/learner/courses" element={<Courses />} />
        <Route path="/learner/checkout/:courseId" element={<CourseCheckout />} />
        <Route path="/learner/payments" element={<Payments />} />
        <Route path="/learner/invoice/:paymentId" element={<Invoice />} />
        <Route path="/learner/licence" element={<Licence />} />
        <Route path="/learner/progress" element={<Progress />} />
        <Route path="/learner/practice-test" element={<PracticeTest />} />
      </Routes>
      <ChatbotWidget />
    </BrowserRouter>
  );
}