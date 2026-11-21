import React, { useState } from 'react';
import { X, ArrowRight, CheckCircle2 } from 'lucide-react';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setError('Please provide a valid email address.');
      return;
    }
    setError('');
    setSubmitted(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 border border-[#E9D5FF] shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 text-[#6B637C] hover:text-[#1E1B2E] rounded-full hover:bg-[#F3E8FF] transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="text-xl font-display font-bold text-[#1E1B2E] mb-2">
          Reset Password
        </h3>
        <p className="text-xs text-[#524B63] mb-6">
          Enter your registered email and we will send a password reset link.
        </p>

        {submitted ? (
          <div className="text-center py-4">
            <CheckCircle2 className="w-10 h-10 text-[#7C3AED] mx-auto mb-3" />
            <h4 className="text-base font-bold text-[#1E1B2E] mb-1">
              Reset Link Sent
            </h4>
            <p className="text-xs text-[#524B63] mb-6">
              A temporary password reset link has been dispatched to <strong>{email}</strong>.
            </p>
            <button
              onClick={() => {
                setSubmitted(false);
                onClose();
              }}
              className="w-full py-3 text-xs font-semibold text-white bg-[#7C3AED] rounded-xl hover:bg-[#6D28D9] transition-colors cursor-pointer"
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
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
                className="w-full px-4 py-2.5 text-xs bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white rounded-xl outline-none text-[#1E1B2E]"
              />
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <button
              type="submit"
              className="w-full py-3 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Send Reset Instructions</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
