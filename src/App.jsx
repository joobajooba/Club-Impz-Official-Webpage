import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router';
import CardNav from './components/CardNav/CardNav.jsx';
import Home from './pages/Home.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import ClubCalendar from './pages/ClubCalendar.jsx';
import Faqs from './pages/Faqs.jsx';
import OfficialLinks from './pages/OfficialLinks.jsx';
import Members from './pages/Members.jsx';
import MeetTheTeam from './pages/MeetTheTeam.jsx';
import Models from './pages/Models.jsx';
import NotFound from './pages/NotFound.jsx';
import SignUp from './pages/SignUp.jsx';
import LogIn from './pages/LogIn.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Profile from './pages/Profile.jsx';
import LegalPage from './pages/LegalPage.jsx';
import termsText from './legal/terms.md?raw';
import privacyText from './legal/privacy-policy.md?raw';
import { PAGES } from './siteMap.js';

// Menu pages that have been built; the rest say "Coming soon!" for now.
const BUILT = {
  '/community/club-calendar': <ClubCalendar />,
  '/community/members': <Members />,
  '/info/faqs': <Faqs />,
  '/info/meet-the-team': <MeetTheTeam />,
  '/info/official-links': <OfficialLinks />,
  '/tools/3d-models': <Models />,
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
            <Route key={page.path} path={page.path} element={BUILT[page.path] ?? <ComingSoon title={page.label} />} />
          ))}
          <Route path="/signup" element={<SignUp />} />
          <Route path="/login" element={<LogIn />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/terms" element={<LegalPage title="Terms" text={termsText} />} />
          <Route path="/privacy" element={<LegalPage title="Privacy Policy" text={privacyText} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}
