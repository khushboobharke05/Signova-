import React from 'react';
import { Heart } from 'lucide-react';

export const AboutSection: React.FC = () => {
  return (
    <section id="about" className="py-20 bg-[#FAF8FD]">
      <div className="max-w-4xl mx-auto px-6 text-center">
        
        <div className="w-10 h-10 rounded-2xl bg-white border border-[#E9D5FF] flex items-center justify-center text-[#7C3AED] mx-auto mb-6 shadow-xs">
          <Heart className="w-4 h-4 text-[#7C3AED]" />
        </div>

        <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#1E1B2E] tracking-tight mb-4">
          Why Signova Exists
        </h2>

        <p className="text-base sm:text-lg text-[#524B63] leading-relaxed mb-6 max-w-2xl mx-auto">
          Millions of people in India use Indian Sign Language every day, yet everyday situations—visiting a doctor, attending a class, or collaborating at work—often lack accessible translation.
        </p>

        <p className="text-sm sm:text-base text-[#6B637C] leading-relaxed max-w-2xl mx-auto">
          Signova was created to make communication inclusive and effortless. By enabling real-time video translation between spoken language and Indian Sign Language, we help ensure everyone can connect with autonomy, understanding, and dignity.
        </p>

      </div>
    </section>
  );
};
