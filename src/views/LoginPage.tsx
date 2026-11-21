import React, { useState } from 'react';
import { Sparkles, ArrowLeft, ArrowRight, Eye, EyeOff, Info, CheckCircle2 } from 'lucide-react';
import { ViewMode, UserProfile } from '../types';
import { authAPI, setToken } from '../services/api';

interface LoginPageProps {
  onNavigate: (view: ViewMode) => void;
  onLoginSuccess: (user: UserProfile) => void;
  onOpenForgotPassword: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onNavigate,
  onLoginSuccess,
  onOpenForgotPassword,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password || password.length < 4) {
      setError('Please enter your password.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await authAPI.login(email, password);
      setToken(result.access_token);
      onLoginSuccess(result.user);
    } catch (err: unknown) {
      setLoading(false);
      const errMsg = err instanceof Error ? err.message : '';
      if (errMsg.includes('fetch') || errMsg.includes('Failed to fetch') || errMsg.includes('NetworkError')) {
        // Backend offline fallback — demo mode
        setError('Backend not running. Using demo mode.');
        const inferredName = email.split('@')[0];
        const capitalizedName = inferredName.charAt(0).toUpperCase() + inferredName.slice(1);
        onLoginSuccess({ name: capitalizedName || 'User', email, role: 'deaf' });
      } else {
        setError(errMsg || 'Login failed. Please try again.');
      }
    }
  };

  const handleDemoLogin = async () => {
    setEmail('priya.sharma@signova.org');
    setPassword('demo1234');
    setError('');
    setLoading(true);

    try {
      const result = await authAPI.login('priya.sharma@signova.org', 'demo1234');
      setToken(result.access_token);
      onLoginSuccess(result.user);
    } catch {
      onLoginSuccess({
        name: 'Priya Sharma',
        email: 'priya.sharma@signova.org',
        role: 'deaf',
      });
    } finally {
      setLoading(false);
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
            Sign in to SIGNOVA
          </h2>
          <p className="text-sm text-[#524B63] mt-2">
            Enter your credentials to access your communication dashboard.
          </p>
        </div>

        {/* Login Box */}
        <div className="bg-white py-8 px-6 sm:px-10 rounded-3xl border border-[#E9D5FF] shadow-[0_15px_40px_rgba(124,58,237,0.05)]">
          
          {/* Info Banner */}
          <div className="mb-6 p-3 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-start gap-2.5 text-xs text-[#524B63]">
            <Info className="w-4 h-4 text-[#7C3AED] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-[#5B21B6] block">Signova Authentication</span>
              Sign in with your account, or use the quick demo sign-in below.
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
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
                placeholder="name@example.com"
                required
                className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white focus:ring-2 focus:ring-[#7C3AED]/20 rounded-2xl outline-none transition-all text-[#1E1B2E] placeholder-[#9C92AF]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#3E384D]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={onOpenForgotPassword}
                  className="text-xs font-semibold text-[#7C3AED] hover:text-[#5B21B6] transition-colors cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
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
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#5B21B6] hover:to-[#6D28D9] rounded-2xl shadow-sm transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Quick Demo Sign-in */}
            <button
              type="button"
              onClick={handleDemoLogin}
              className="w-full py-3 text-xs font-semibold text-[#6D28D9] bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#7C3AED]" />
              <span>One-Click Demo Sign-In (Priya Sharma)</span>
            </button>
          </form>

          {/* Create Account link */}
          <div className="mt-6 pt-6 border-t border-[#F3E8FF] text-center">
            <p className="text-xs text-[#524B63]">
              Don&apos;t have an account yet?{' '}
              <button
                onClick={() => onNavigate('register')}
                className="font-semibold text-[#7C3AED] hover:text-[#5B21B6] hover:underline cursor-pointer"
              >
                Create Account
              </button>
            </p>
          </div>

        </div>

      </div>
    </div>
  );
};
