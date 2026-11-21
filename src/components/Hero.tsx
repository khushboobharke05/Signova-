import React from 'react';
import { ArrowRight } from 'lucide-react';

interface HeroProps {
  onGetStarted: () => void;
}

export const Hero: React.FC<HeroProps> = ({ onGetStarted }) => {
  return (
    <section className="pt-32 pb-16 md:pt-40 md:pb-24">
      <div className="max-w-6xl mx-auto px-6">
        
        {/* Top Text Block */}
        <div className="max-w-2xl mx-auto text-center mb-12">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-display font-bold text-[#1E1B2E] tracking-tight leading-[1.15] mb-5 text-balance">
            Communication without <span className="text-gradient-purple">boundaries</span>.
          </h1>
          
          <p className="text-base sm:text-lg text-[#524B63] leading-relaxed mb-8 max-w-xl mx-auto">
            Signova helps hearing individuals and people who use Indian Sign Language connect seamlessly through inclusive video calls and live text captions.
          </p>

          <div>
            <button
              onClick={onGetStarted}
              className="inline-flex items-center gap-2 px-8 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#5B21B6] hover:to-[#6D28D9] rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer group"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>

        {/* Hero Video Call Illustration */}
        <div className="max-w-4xl mx-auto">
          <div className="rounded-3xl p-3 sm:p-4 bg-white/90 border border-[#E9D5FF] shadow-[0_15px_45px_rgba(124,58,237,0.06)]">
            <div className="rounded-2xl overflow-hidden aspect-[16/9] bg-[#EDE9FE]/50 relative">
              <img
                src="/src/assets/images/hero_isl_videocall_1794479863673.jpg"
                alt="Two people communicating smoothly through a video call with Indian Sign Language and live captions"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
