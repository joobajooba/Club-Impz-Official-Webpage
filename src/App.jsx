import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router';
import CardNav from './components/CardNav/CardNav.jsx';
import Home from './pages/Home.jsx';
import BlankPage from './pages/BlankPage.jsx';
import Members from './pages/Members.jsx';
import NotFound from './pages/NotFound.jsx';
import SignUp from './pages/SignUp.jsx';
import LogIn from './pages/LogIn.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Profile from './pages/Profile.jsx';
import LegalDraft from './pages/LegalDraft.jsx';
import { PAGES } from './siteMap.js';

// Menu pages that are built. The rest stay blank for now.
const READY = {
  '/community/members': <Members />,
};

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]); // braces: newer browsers return a Promise here

  return (
    <>
      <CardNav />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          {PAGES.map(page => (
            <Route key={page.path} path={page.path} element={READY[page.path] ?? <BlankPage title={page.label} />} />
          ))}
          <Route path="/signup" element={<SignUp />} />
          <Route path="/login" element={<LogIn />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/terms" element={<LegalDraft title="Terms" />} />
          <Route path="/privacy" element={<LegalDraft title="Privacy Policy" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}
