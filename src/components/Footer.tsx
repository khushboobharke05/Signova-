import React from 'react';
import { Sparkles } from 'lucide-react';
import { ViewMode } from '../types';

interface FooterProps {
  onNavigate: (view: ViewMode) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="bg-white border-t border-[#E9D5FF] py-12">
      <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-6">
        
        {/* Brand */}
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-[#7C3AED] flex items-center justify-center text-white">
            <Sparkles className="w-3 h-3 text-white" />
          </span>
          <span className="font-display font-bold text-lg text-[#1E1B2E]">
            SIGNOVA
          </span>
        </div>

        {/* Links */}
        <div className="flex items-center gap-6 text-xs text-[#524B63]">
          <button
            onClick={() => {
              onNavigate('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="hover:text-[#7C3AED] transition-colors cursor-pointer"
          >
            Home
          </button>
          <button
            onClick={() => {
              onNavigate('landing');
              setTimeout(() => {
                const el = document.getElementById('about');
                el?.scrollIntoView({ behavior: 'smooth' });
              }, 100);
            }}
            className="hover:text-[#7C3AED] transition-colors cursor-pointer"
          >
            About
          </button>
          <button
            onClick={() => onNavigate('login')}
            className="hover:text-[#7C3AED] transition-colors cursor-pointer"
          >
            Login
          </button>
        </div>

        {/* Copyright */}
        <div className="text-xs text-[#6B637C]">
          <p>© {new Date().getFullYear()} SIGNOVA. Inclusive communication platform.</p>
        </div>

      </div>
    </footer>
  );
};
