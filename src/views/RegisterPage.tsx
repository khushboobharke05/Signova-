import React, { useState } from 'react';
import { Sparkles, ArrowLeft, ArrowRight, Eye, EyeOff, Info, Heart, User, Building } from 'lucide-react';
import { ViewMode, UserProfile } from '../types';
import { authAPI, setToken } from '../services/api';

interface RegisterPageProps {
  onNavigate: (view: ViewMode) => void;
  onRegisterSuccess: (user: UserProfile) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onNavigate,
  onRegisterSuccess,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<'deaf' | 'ally' | 'professional'>('deaf');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Please provide your name.');
      return;
    }
    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await authAPI.register({ name: fullName.trim(), email: email.trim(), password, role });
      setToken(result.access_token);
      onRegisterSuccess(result.user);
    } catch (err: unknown) {
      setLoading(false);
      const errMsg = err instanceof Error ? err.message : '';
      if (errMsg.toLowerCase().includes('already')) {
        setError('An account with this email already exists. Please sign in.');
      } else if (errMsg.includes('fetch') || errMsg.includes('Failed to fetch') || errMsg.includes('NetworkError')) {
        // Backend offline fallback
        onRegisterSuccess({ name: fullName.trim(), email: email.trim(), role });
      } else {
        setError(errMsg || 'Registration failed. Please try again.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8FD] flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      
      {/* Back button */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md mb-6 px-4">
        <button
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#6B637C] hover:text-[#1E1B2E] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md px-4">
        
        {/* Brand header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#A855F7] text-white shadow-sm mb-4">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#1E1B2E]">
            Create your account
          </h2>
          <p className="text-sm text-[#524B63] mt-2">
            Join Signova to start holding inclusive video calls.
          </p>
        </div>

        {/* Registration Box */}
        <div className="bg-white py-8 px-6 sm:px-10 rounded-3xl border border-[#E9D5FF] shadow-[0_15px_40px_rgba(124,58,237,0.05)]">
          
          {/* Prototype Banner */}
          <div className="mb-5 p-3 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-start gap-2.5 text-xs text-[#524B63]">
            <Info className="w-4 h-4 text-[#7C3AED] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-[#5B21B6] block">Prototype Demo Authentication</span>
              Register with any email to test persistent meetings and dashboards.
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            
            {/* Role Selector */}
            <div>
              <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                I am using Signova as:
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('deaf')}
                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                    role === 'deaf'
                      ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-semibold'
                      : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63] hover:border-[#C4B5FD]'
                  }`}
                >
                  <Heart className="w-4 h-4 mx-auto mb-1 text-[#7C3AED]" />
                  <span className="text-[11px] block">ISL Signer</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('ally')}
                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                    role === 'ally'
                      ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-semibold'
                      : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63] hover:border-[#C4B5FD]'
                  }`}
                >
                  <User className="w-4 h-4 mx-auto mb-1 text-[#7C3AED]" />
                  <span className="text-[11px] block">Hearing Ally</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('professional')}
                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                    role === 'professional'
                      ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-semibold'
                      : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63] hover:border-[#C4B5FD]'
                  }`}
                >
                  <Building className="w-4 h-4 mx-auto mb-1 text-[#7C3AED]" />
                  <span className="text-[11px] block">Organization</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g. Vikram Mehta"
                required
                className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white focus:ring-2 focus:ring-[#7C3AED]/20 rounded-2xl outline-none transition-all text-[#1E1B2E] placeholder-[#9C92AF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                placeholder="vikram@example.com"
                required
                className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white focus:ring-2 focus:ring-[#7C3AED]/20 rounded-2xl outline-none transition-all text-[#1E1B2E] placeholder-[#9C92AF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="••••••••"
                  required
                  className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white focus:ring-2 focus:ring-[#7C3AED]/20 rounded-2xl outline-none transition-all text-[#1E1B2E] placeholder-[#9C92AF] pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6B637C] hover:text-[#1E1B2E] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="••••••••"
                required
                className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white focus:ring-2 focus:ring-[#7C3AED]/20 rounded-2xl outline-none transition-all text-[#1E1B2E] placeholder-[#9C92AF]"
              />
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#5B21B6] hover:to-[#6D28D9] rounded-2xl shadow-sm transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              <span>{loading ? 'Creating account...' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Link back to login */}
          <div className="mt-6 pt-6 border-t border-[#F3E8FF] text-center">
            <p className="text-xs text-[#524B63]">
              Already have an account?{' '}
              <button
                onClick={() => onNavigate('login')}
                className="font-semibold text-[#7C3AED] hover:text-[#5B21B6] hover:underline cursor-pointer"
              >
                Sign In
              </button>
            </p>
          </div>

        </div>

      </div>
    </div>
  );
};
