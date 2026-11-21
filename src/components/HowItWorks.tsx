import React from 'react';
import { Mic, Hand } from 'lucide-react';

export const HowItWorks: React.FC = () => {
  return (
    <section id="how-it-works" className="py-20 bg-white border-y border-[#F3E8FF]">
      <div className="max-w-5xl mx-auto px-6">
        
        {/* Section Header */}
        <div className="text-center max-w-xl mx-auto mb-12">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#1E1B2E] tracking-tight mb-3">
            How It Works
          </h2>
          <p className="text-sm sm:text-base text-[#524B63] leading-relaxed">
            Two simple pathways that make two-way communication natural and effortless.
          </p>
        </div>

        {/* Two Feature Cards Only */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          
          {/* Card 1: Speech to Text */}
          <div className="bg-[#FAF8FD] border border-[#E9D5FF] rounded-3xl p-8 sm:p-10 transition-all hover:shadow-[0_10px_30px_rgba(124,58,237,0.05)] hover:border-[#C4B5FD] flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#E9D5FF] flex items-center justify-center text-[#7C3AED] mb-6 shadow-xs">
                <Mic className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-display font-bold text-[#1E1B2E] mb-3">
                Speech to Text
              </h3>
              <p className="text-sm text-[#524B63] leading-relaxed">
                When a hearing individual speaks into their microphone, Signova instantly converts their spoken words into clear, live text captions on screen.
              </p>
            </div>
          </div>

          {/* Card 2: Indian Sign Language to Text */}
          <div className="bg-[#FAF8FD] border border-[#E9D5FF] rounded-3xl p-8 sm:p-10 transition-all hover:shadow-[0_10px_30px_rgba(124,58,237,0.05)] hover:border-[#C4B5FD] flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#E9D5FF] flex items-center justify-center text-[#7C3AED] mb-6 shadow-xs">
                <Hand className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-display font-bold text-[#1E1B2E] mb-3">
                Indian Sign Language to Text
              </h3>
              <p className="text-sm text-[#524B63] leading-relaxed">
                When a Deaf user communicates using Indian Sign Language on camera, Signova recognizes their hand gestures and generates instant text for hearing participants.
              </p>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};
