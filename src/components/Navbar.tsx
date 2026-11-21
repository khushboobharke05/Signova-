import React, { useState } from 'react';
import { Sparkles, Menu, X, ArrowRight, User } from 'lucide-react';
import { ViewMode, UserProfile } from '../types';

interface NavbarProps {
  currentView: ViewMode;
  onNavigate: (view: ViewMode) => void;
  currentUser: UserProfile | null;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  currentUser,
  onLogout,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleHomeClick = (e: React.MouseEvent) => {
    e.preventDefault();
    onNavigate('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setMobileMenuOpen(false);
  };

  const handleAboutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (currentView !== 'landing') {
      onNavigate('landing');
      setTimeout(() => {
        const el = document.getElementById('about');
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      const el = document.getElementById('about');
      el?.scrollIntoView({ behavior: 'smooth' });
    }
    setMobileMenuOpen(false);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-white/85 backdrop-blur-md border-b border-[#E9D5FF]/60 transition-all">
      <div className="max-w-6xl mx-auto px-6 h-18 flex items-center justify-between gap-8">
        
        {/* Brand Logo */}
        <button
          onClick={handleHomeClick}
          className="flex items-center gap-2.5 text-left focus:outline-none cursor-pointer"
        >
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7C3AED] via-[#8B5CF6] to-[#C4B5FD] flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-4 h-4 text-white" />
          </span>
          <span className="font-display font-bold text-2xl tracking-tight text-[#1E1B2E]">
            SIGNOVA
          </span>
        </button>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#524B63]">
          <button
            onClick={handleHomeClick}
            className={`hover:text-[#7C3AED] transition-colors cursor-pointer ${
              currentView === 'landing' ? 'text-[#7C3AED] font-semibold' : ''
            }`}
          >
            Home
          </button>
          <button
            onClick={handleAboutClick}
            className="hover:text-[#7C3AED] transition-colors cursor-pointer"
          >
            About
          </button>
        </nav>

        {/* Action Button: Login / Dashboard */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#524B63] font-medium hidden sm:inline">
                {currentUser.name}
              </span>
              <button
                onClick={() => onNavigate('dashboard')}
                className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'dashboard'
                    ? 'bg-[#F3E8FF] text-[#6D28D9]'
                    : 'text-[#524B63] hover:text-[#7C3AED]'
                }`}
              >
                <User className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>Dashboard</span>
              </button>
              <button
                onClick={onLogout}
                className="px-3.5 py-1.5 text-xs text-[#6B637C] hover:text-[#1E1B2E] transition-colors cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              onClick={() => onNavigate('login')}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl shadow-xs transition-all duration-200 cursor-pointer whitespace-nowrap"
            >
              Login
            </button>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-2 text-[#524B63] hover:text-[#1E1B2E] rounded-lg"
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white/95 backdrop-blur-lg border-b border-[#E9D5FF] px-6 py-4 space-y-3">
          <button
            onClick={handleHomeClick}
            className="block w-full text-left py-2 text-sm font-medium text-[#241E34]"
          >
            Home
          </button>
          <button
            onClick={handleAboutClick}
            className="block w-full text-left py-2 text-sm font-medium text-[#524B63]"
          >
            About
          </button>
          <div className="pt-2 border-t border-[#F3E8FF]">
            {currentUser ? (
              <div className="space-y-2">
                <button
                  onClick={() => {
                    onNavigate('dashboard');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#7C3AED] rounded-xl text-center"
                >
                  Go to Dashboard
                </button>
                <button
                  onClick={() => {
                    onLogout();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2 text-xs text-[#6B637C] text-center"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  onNavigate('login');
                  setMobileMenuOpen(false);
                }}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#7C3AED] rounded-xl text-center"
              >
                Login
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
