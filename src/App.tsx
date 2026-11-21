import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { HowItWorks } from './components/HowItWorks';
import { AboutSection } from './components/AboutSection';
import { Footer } from './components/Footer';
import { LoginPage } from './views/LoginPage';
import { RegisterPage } from './views/RegisterPage';
import { DashboardPage } from './views/DashboardPage';
import { ForgotPasswordModal } from './views/ForgotPasswordModal';
import { MeetingRoomModal } from './views/MeetingRoomModal';
import { ViewMode, UserProfile, MeetingItem } from './types';
import { getStoredUser, setStoredUser, findMeetingByCode } from './utils/storage';
import { getToken, setToken, authAPI, meetingsAPI } from './services/api';

function getSessionGuestUser(): UserProfile {
  try {
    const raw = sessionStorage.getItem('signova_guest_session');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.email) return parsed;
    }
  } catch {}
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const guestUser: UserProfile = {
    id: `guest-${rand.toLowerCase()}`,
    name: `Guest ${rand}`,
    email: `guest-${rand.toLowerCase()}@signova.org`,
    role: 'ally',
  };
  try {
    sessionStorage.setItem('signova_guest_session', JSON.stringify(guestUser));
  } catch {}
  return guestUser;
}

export default function App() {
  const [currentView, setCurrentView] = useState<ViewMode>('landing');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => getStoredUser());
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [activeMeeting, setActiveMeeting] = useState<MeetingItem | null>(null);

  // Authenticate session on mount using JWT token if present
  useEffect(() => {
    const token = getToken();
    if (token) {
      authAPI
        .me()
        .then((user) => {
          setCurrentUser(user);
          setStoredUser(user);
        })
        .catch(() => {
          // Token expired or server restarted
          setToken(null);
        });
    }
  }, []);

  // Check for direct room code in URL hash on mount (e.g. #m/sign-7821)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.startsWith('#m/')) {
      const roomCode = hash.replace('#m/', '').trim();
      if (roomCode) {
        // Try backend first
        meetingsAPI.getByCode(roomCode).then((remoteRoom) => {
          if (remoteRoom) {
            setActiveMeeting(remoteRoom);
            return;
          }
          const found = findMeetingByCode(roomCode);
          if (found) {
            setActiveMeeting(found);
          } else {
            const newRoom: MeetingItem = {
              id: `m-${Date.now()}`,
              title: `Room: ${roomCode}`,
              code: roomCode,
              date: 'Today',
              time: 'Just now',
              duration: 'Live',
              participants: 2,
              mode: 'Dual Captions',
              ownerEmail: currentUser ? currentUser.email : 'guest@signova.org',
              status: 'active',
              isDemo: false,
              transcripts: [],
            };
            setActiveMeeting(newRoom);
          }
        }).catch(() => {
          const found = findMeetingByCode(roomCode);
          if (found) {
            setActiveMeeting(found);
          }
        });
      }
    }
  }, [currentUser]);

  const handleLoginSuccess = (user: UserProfile) => {
    setStoredUser(user);
    setCurrentUser(user);
    setCurrentView('dashboard');
  };

  const handleRegisterSuccess = (user: UserProfile) => {
    setStoredUser(user);
    setCurrentUser(user);
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    setToken(null);
    setStoredUser(null);
    setCurrentUser(null);
    setCurrentView('landing');
  };

  const handleGetStarted = () => {
    if (currentUser) {
      setCurrentView('dashboard');
    } else {
      setCurrentView('register');
    }
  };

  // Protected route guard: If trying to access dashboard while unauthenticated
  const handleNavigate = (view: ViewMode) => {
    if (view === 'dashboard' && !currentUser) {
      setCurrentView('login');
      return;
    }
    setCurrentView(view);
  };

  return (
    <div className="min-h-screen bg-[#FAF8FD] text-[#241E34] flex flex-col font-sans selection:bg-[#E9D5FF] selection:text-[#581C87]">
      
      {/* Show Navbar on Landing and Dashboard views */}
      {currentView !== 'login' && currentView !== 'register' && !activeMeeting && (
        <Navbar
          currentView={currentView}
          onNavigate={handleNavigate}
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      )}

      {/* Main View Router */}
      <main className="flex-1">
        {currentView === 'landing' && (
          <>
            {/* 1. Landing Hero: Headline, Short Description, Get Started, Video Call Illustration */}
            <Hero onGetStarted={handleGetStarted} />

            {/* 2. How It Works: Exactly 2 feature cards (Speech to Text & ISL to Text) */}
            <HowItWorks />

            {/* 3. About: Short section explaining why Signova exists and its inclusive mission */}
            <AboutSection />
          </>
        )}

        {currentView === 'login' && (
          <LoginPage
            onNavigate={handleNavigate}
            onLoginSuccess={handleLoginSuccess}
            onOpenForgotPassword={() => setForgotPasswordOpen(true)}
          />
        )}

        {currentView === 'register' && (
          <RegisterPage
            onNavigate={handleNavigate}
            onRegisterSuccess={handleRegisterSuccess}
          />
        )}

        {currentView === 'dashboard' && (
          currentUser ? (
            <DashboardPage
              user={currentUser}
              onNavigate={handleNavigate}
              onLogout={handleLogout}
              onLaunchMeeting={(meeting) => setActiveMeeting(meeting)}
            />
          ) : (
            // Fallback redirect if logged out
            <LoginPage
              onNavigate={handleNavigate}
              onLoginSuccess={handleLoginSuccess}
              onOpenForgotPassword={() => setForgotPasswordOpen(true)}
            />
          )
        )}
      </main>

      {/* Footer on Landing & Dashboard */}
      {currentView !== 'login' && currentView !== 'register' && !activeMeeting && (
        <Footer onNavigate={handleNavigate} />
      )}

      {/* Forgot Password Modal */}
      <ForgotPasswordModal
        isOpen={forgotPasswordOpen}
        onClose={() => setForgotPasswordOpen(false)}
      />

      {/* Live Video Call Room (Active Media & Speech-to-Text & ISL Interface) */}
      {activeMeeting && (
        <MeetingRoomModal
          meeting={activeMeeting}
          currentUser={currentUser || getSessionGuestUser()}
          onLeave={() => {
            setActiveMeeting(null);
            if (window.location.hash.startsWith('#m/')) {
              window.history.pushState(null, '', window.location.pathname);
            }
          }}
        />
      )}
    </div>
  );
}
