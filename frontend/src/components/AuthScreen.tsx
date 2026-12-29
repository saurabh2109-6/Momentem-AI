'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Lock,
  User,
  Calendar,
  ArrowRight,
  ShieldCheck,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/utils/api';
import { MomentumLogo } from '@/components/MomentumLogo';
import {
  AuroraBackground,
  AnimatedProgressBar,
  MA_EASE,
} from '@/components/ui/MotionPrimitives';

const MomentumScene = dynamic(
  () => import('@/components/three/MomentumScene').then((m) => m.MomentumScene),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[280px] flex items-center justify-center">
        <MomentumLogo size="xl" animated />
      </div>
    ),
  },
);

export type AuthMode =
  | 'login'
  | 'register'
  | 'otp-request'
  | 'otp-verify'
  | 'forgot'
  | 'reset';

type EmailStatus = {
  state: 'idle' | 'checking' | 'valid' | 'invalid' | 'already_registered';
  message: string;
};

interface AuthUserPayload {
  id?: string;
  email?: string;
  username?: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string;
}

const EMAIL_FORMAT_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const TYPO_DOMAINS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmil.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
};

const BLOCKED_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'invalid.com',
  'localhost',
]);

function validateEmailClient(rawEmail: string): { valid: boolean; message?: string } {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return { valid: false, message: 'Email ID is required' };
  }
  const parts = email.split('@');
  if (parts.length !== 2 || !EMAIL_FORMAT_REGEX.test(email)) {
    return { valid: false, message: 'Please enter a valid email address (e.g. name@gmail.com)' };
  }
  const [localPart, domain] = parts;
  if (
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    domain.includes('..')
  ) {
    return { valid: false, message: 'Please enter a valid email address' };
  }
  const tld = domain.split('.').pop() || '';
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return { valid: false, message: 'Invalid email domain extension' };
  }
  if (TYPO_DOMAINS[domain]) {
    return {
      valid: false,
      message: `Invalid email domain "${domain}". Did you mean "${TYPO_DOMAINS[domain]}"?`,
    };
  }
  if (BLOCKED_DOMAINS.has(domain)) {
    return { valid: false, message: 'Please use a real email address to receive your OTP' };
  }
  return { valid: true };
}

function extractApiError(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string | string[] }; status?: number } } | null;
  if (!e?.response) {
    return 'Unable to reach the server right now. Please check your connection and try again.';
  }
  const msg = e.response.data?.message;
  if (Array.isArray(msg)) {
    return msg.join(' • ');
  }
  if (typeof msg === 'string' && msg.trim()) {
    return msg;
  }
  return fallback;
}

function AuthScreenInner({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const queryMode = searchParams.get('mode');
  const resolvedInitialMode: AuthMode =
    queryMode === 'register' || queryMode === 'login' || queryMode === 'forgot'
      ? queryMode
      : initialMode;
  const [mode, setMode] = useState<AuthMode>(resolvedInitialMode);
  const [slideDir, setSlideDir] = useState<number>(1);

  // Registration & Login fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [age, setAge] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // Email validation & OTP states
  const [emailStatus, setEmailStatus] = useState<EmailStatus>({ state: 'idle', message: '' });
  const [otpArray, setOtpArray] = useState<string[]>(Array(6).fill(''));
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const otpInputsRef = useRef<Array<HTMLInputElement | null>>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Handle countdown interval
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Debounced live email availability & domain check during registration
  useEffect(() => {
    if (mode !== 'register' || isOtpVerified) return;

    const trimmed = email.trim();
    if (!trimmed) {
      return;
    }

    const clientCheck = validateEmailClient(trimmed);
    if (!clientCheck.valid) {
      const id = setTimeout(() => {
        setEmailStatus({ state: 'invalid', message: clientCheck.message || 'Invalid email address' });
      }, 0);
      return () => clearTimeout(id);
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setEmailStatus({ state: 'checking', message: 'Checking email...' });
      try {
        const res = await api.post('/auth/check-email', { email: trimmed });
        if (cancelled) return;
        if (!res.data.valid) {
          setEmailStatus({
            state: 'invalid',
            message: res.data.message || 'Invalid email address',
          });
        } else if (!res.data.available) {
          setEmailStatus({
            state: 'already_registered',
            message: res.data.message || 'This email is already registered.',
          });
        } else {
          setEmailStatus({
            state: 'valid',
            message: 'Email is valid and available',
          });
        }
      } catch {
        if (!cancelled) {
          setEmailStatus({ state: 'idle', message: '' });
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, mode, isOtpVerified]);

  const resetOtpState = () => {
    setOtpArray(Array(6).fill(''));
    setOtpCode('');
    setOtpSent(false);
    setIsOtpVerified(false);
    setCooldown(0);
  };

  const MODE_ORDER: Record<AuthMode, number> = {
    login: 0,
    'otp-request': 1,
    'otp-verify': 2,
    forgot: 1,
    reset: 2,
    register: 3,
  };

  const handleModeChange = (newMode: AuthMode) => {
    setSlideDir(MODE_ORDER[newMode] >= MODE_ORDER[mode] ? 1 : -1);
    setMode(newMode);
    setError(null);
    setSuccess(null);
    if (newMode === 'otp-verify' || newMode === 'reset') {
      setOtpArray(Array(6).fill(''));
      setOtpCode('');
      setTimeout(() => otpInputsRef.current[0]?.focus(), 180);
    }
    if (newMode === 'login') {
      setEmailStatus({ state: 'idle', message: '' });
    }
  };

  const handleEmailInputChange = (value: string) => {
    setEmail(value);
    setError(null);
    if (!value.trim()) {
      setEmailStatus({ state: 'idle', message: '' });
    }
    if (mode === 'register' && (otpSent || isOtpVerified)) {
      resetOtpState();
    }
  };

  const handleSendRegistrationOtp = async () => {
    setError(null);
    setSuccess(null);

    const trimmedEmail = email.trim().toLowerCase();
    const clientCheck = validateEmailClient(trimmedEmail);
    if (!clientCheck.valid) {
      const msg = clientCheck.message || 'Please enter a valid email address';
      setEmailStatus({ state: 'invalid', message: msg });
      setError(msg);
      return;
    }

    setIsSendingOtp(true);
    try {
      const checkRes = await api.post('/auth/check-email', { email: trimmedEmail });
      if (!checkRes.data.valid) {
        setEmailStatus({ state: 'invalid', message: checkRes.data.message });
        setError(checkRes.data.message);
        return;
      }
      if (!checkRes.data.available) {
        setEmailStatus({ state: 'already_registered', message: checkRes.data.message });
        setError(checkRes.data.message);
        return;
      }

      await api.post('/auth/otp/request', { email: trimmedEmail, purpose: 'register' });
      setEmail(trimmedEmail);
      setOtpSent(true);
      setIsOtpVerified(false);
      setOtpArray(Array(6).fill(''));
      setOtpCode('');
      setCooldown(60);
      setEmailStatus({ state: 'valid', message: 'OTP sent! Enter the 6-digit code below.' });
      setSuccess('Verification OTP sent to your email. Check your inbox and verify below.');
      setTimeout(() => otpInputsRef.current[0]?.focus(), 100);
    } catch (err: unknown) {
      setError(extractApiError(err, 'Failed to send verification OTP.'));
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyRegistrationOtp = async () => {
    if (otpCode.length !== 6) {
      setError('Please enter the complete 6-digit OTP code.');
      return;
    }
    setError(null);
    setSuccess(null);
    setIsVerifyingOtp(true);
    try {
      const res = await api.post('/auth/otp/verify', {
        email: email.trim().toLowerCase(),
        code: otpCode,
        purpose: 'register',
      });
      if (res.data.verified || res.data.isNewUser) {
        setIsOtpVerified(true);
        setEmailStatus({ state: 'valid', message: 'Email verified successfully ✓' });
        setSuccess('Email OTP verified! Set your password and click Complete Registration.');
      }
    } catch (err: unknown) {
      setError(extractApiError(err, 'Invalid or expired OTP code. Please try again.'));
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setError(null);
    setSuccess(null);
    setIsSendingOtp(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      if (mode === 'forgot' || mode === 'reset') {
        await api.post('/auth/forgot-password', { email: cleanEmail });
      } else {
        await api.post('/auth/otp/request', {
          email: cleanEmail,
          purpose: mode === 'register' ? 'register' : 'login',
        });
      }
      setCooldown(60);
      setOtpArray(Array(6).fill(''));
      setOtpCode('');
      setSuccess('A new OTP code has been dispatched to your email.');
    } catch (err: unknown) {
      setError(extractApiError(err, 'Failed to resend OTP'));
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleOtpInputChange = (val: string, index: number) => {
    if (val && !/^\d$/.test(val)) return;
    const newArr = [...otpArray];
    newArr[index] = val;
    setOtpArray(newArr);
    setOtpCode(newArr.join(''));

    if (val && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace' && !otpArray[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedStr = e.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, 6);
    if (!pastedStr) return;

    const newArr = Array(6).fill('');
    pastedStr.split('').forEach((char, i) => {
      newArr[i] = char;
    });
    setOtpArray(newArr);
    setOtpCode(newArr.join(''));

    const focusIdx = Math.min(pastedStr.length, 5);
    otpInputsRef.current[focusIdx]?.focus();
  };

  const saveSessionData = (
    accessToken: string,
    user: AuthUserPayload,
    refreshToken?: string,
  ) => {
    const fullName =
      user.displayName ||
      [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
      user.username ||
      'Student';
    localStorage.setItem('momentum_token', accessToken);
    if (refreshToken) {
      localStorage.setItem('momentum_refresh_token', refreshToken);
    } else {
      localStorage.removeItem('momentum_refresh_token');
    }
    localStorage.setItem('momentum_remember_me', rememberMe ? 'true' : 'false');
    localStorage.setItem('momentum_user', JSON.stringify(user));
    if (user.username) {
      localStorage.setItem('momentum_profile_name', user.username);
    }
    localStorage.setItem('momentum_profile_display_name', fullName);
    localStorage.removeItem('momentum_profile_pic');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (mode === 'register') {
      const fName = firstName.trim();
      const lName = lastName.trim();
      const parsedAge = age.trim() ? Number(age) : undefined;
      const cleanEmail = email.trim().toLowerCase();

      if (fName.length < 2) {
        setError('First name must be at least 2 characters.');
        return;
      }
      if (!lName) {
        setError('Last name is required.');
        return;
      }
      if (parsedAge !== undefined && (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 120)) {
        setError('Please enter a valid age between 10 and 120.');
        return;
      }
      const clientCheck = validateEmailClient(cleanEmail);
      if (!clientCheck.valid) {
        setError(clientCheck.message || 'Please enter a valid email address.');
        return;
      }
      if (emailStatus.state === 'already_registered') {
        setError(emailStatus.message);
        return;
      }
      if (!isOtpVerified && otpCode.length !== 6) {
        setError('Please verify your Email ID with the 6-digit OTP code before registering.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Password and Confirm Password do not match.');
        return;
      }

      setIsLoading(true);
      try {
        const res = await api.post('/auth/register', {
          firstName: fName,
          lastName: lName,
          age: parsedAge,
          email: cleanEmail,
          password,
          confirmPassword,
          otpCode: !isOtpVerified ? otpCode : undefined,
        });
        saveSessionData(res.data.accessToken, res.data.user, res.data.refreshToken);
        setSuccess('Registration complete! Taking you to Momentum...');
        setTimeout(() => {
          router.replace('/dashboard');
        }, 700);
      } catch (err: unknown) {
        const msg = extractApiError(err, 'Registration failed. Please check your details.');
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 409) {
          setEmailStatus({ state: 'already_registered', message: msg });
        }
        setError(msg);
      } finally {
        setIsLoading(false);
      }
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.post('/auth/login', {
          identifier: email.trim(),
          password,
          rememberMe,
        });
        saveSessionData(res.data.accessToken, res.data.user, res.data.refreshToken);
        setSuccess('Logged in successfully! Redirecting to workspace...');
        setTimeout(() => {
          router.replace('/dashboard');
        }, 650);
      } else if (mode === 'otp-request') {
        const cleanEmail = email.trim().toLowerCase();
        const clientCheck = validateEmailClient(cleanEmail);
        if (!clientCheck.valid) {
          setError(clientCheck.message || 'Invalid email address');
          setIsLoading(false);
          return;
        }
        await api.post('/auth/otp/request', { email: cleanEmail, purpose: 'login' });
        setEmail(cleanEmail);
        setSuccess('OTP verification code sent! Check your inbox.');
        setCooldown(60);
        setMode('otp-verify');
        setOtpArray(Array(6).fill(''));
        setOtpCode('');
        setTimeout(() => otpInputsRef.current[0]?.focus(), 100);
      } else if (mode === 'otp-verify') {
        const cleanEmail = email.trim().toLowerCase();
        const res = await api.post('/auth/otp/verify', {
          email: cleanEmail,
          code: otpCode,
          purpose: 'login',
        });
        if (res.data.isNewUser) {
          setIsOtpVerified(true);
          setOtpSent(true);
          setEmailStatus({ state: 'valid', message: 'Email verified via OTP' });
          setSuccess('Email verified! Complete your registration details below.');
          setMode('register');
        } else {
          saveSessionData(res.data.accessToken, res.data.user, res.data.refreshToken);
          setSuccess('OTP verified successfully! Redirecting to workspace...');
          setTimeout(() => {
            router.replace('/dashboard');
          }, 650);
        }
      } else if (mode === 'forgot') {
        const cleanEmail = email.trim().toLowerCase();
        const clientCheck = validateEmailClient(cleanEmail);
        if (!clientCheck.valid) {
          setError(clientCheck.message || 'Please enter a valid email address');
          setIsLoading(false);
          return;
        }
        const res = await api.post('/auth/forgot-password', { email: cleanEmail });
        setEmail(cleanEmail);
        setSuccess(
          res.data?.message ||
            'If an account exists for that email, a 6-digit password reset code has been sent.',
        );
        setCooldown(60);
        setPassword('');
        setConfirmPassword('');
        setOtpArray(Array(6).fill(''));
        setOtpCode('');
        setMode('reset');
        setTimeout(() => otpInputsRef.current[0]?.focus(), 100);
      } else if (mode === 'reset') {
        if (otpCode.length !== 6) {
          setError('Please enter the 6-digit reset OTP code.');
          setIsLoading(false);
          return;
        }
        if (password.length < 8) {
          setError('New password must be at least 8 characters long.');
          setIsLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('New password and Confirm password do not match.');
          setIsLoading(false);
          return;
        }

        const res = await api.post('/auth/reset-password', {
          email: email.trim().toLowerCase(),
          code: otpCode,
          newPassword: password,
          confirmPassword,
        });
        setPassword('');
        setConfirmPassword('');
        setOtpArray(Array(6).fill(''));
        setOtpCode('');
        setMode('login');
        setSuccess(res.data?.message || 'Password reset successful! Sign in with your new password.');
      }
    } catch (err: unknown) {
      setError(extractApiError(err, 'Authentication failed. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const passwordStrengthScore = (() => {
    let score = 0;
    if (password.length >= 8) score += 25;
    if (password.length >= 12) score += 15;
    if (/[A-Z]/.test(password)) score += 20;
    if (/\d/.test(password)) score += 20;
    if (/[^A-Za-z0-9]/.test(password)) score += 20;
    return Math.min(100, score);
  })();
  const passwordStrengthLabel =
    passwordStrengthScore >= 80
      ? 'Strong'
      : passwordStrengthScore >= 55
      ? 'Good'
      : passwordStrengthScore >= 25
      ? 'Fair'
      : 'Weak';
  const passwordStrengthTone =
    passwordStrengthScore >= 80
      ? 'emerald'
      : passwordStrengthScore >= 55
      ? 'cyan'
      : passwordStrengthScore >= 25
      ? 'amber'
      : 'fuchsia';

  return (
    <div className="relative isolate min-h-screen flex flex-col justify-between px-5 sm:px-8 lg:px-12 py-6 overflow-x-hidden bg-[#0F141E]">
      <AuroraBackground variant="auth" />

      {/* Top Navigation Bar — Logo Mark ONLY in top-left corner */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: MA_EASE }}
        className="relative z-20 max-w-7xl w-full mx-auto flex items-center justify-between gap-4 mb-4"
      >
        <Link href="/" aria-label="Momentum home" className="inline-flex items-center">
          <MomentumLogo size="md" showWordmark={false} animated />
        </Link>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full border border-white/[0.12] bg-[#131A27] text-xs font-medium text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/45 transition-colors group"
        >
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          Home
        </Link>
      </motion.div>

      {/* Split 3D Momentum Experience + Clean Architectural Auth Surface */}
      <div className="relative z-10 max-w-7xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center my-auto py-4">
        {/* Left: Genuine 3D Momentum Emblem & Tagline */}
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: MA_EASE }}
          className="hidden lg:flex lg:col-span-6 flex-col justify-between min-h-[540px] pr-4"
        >
          <div className="flex-1 min-h-[380px] w-full relative">
            <MomentumScene variant="auth" />
          </div>

          <div className="space-y-3 border-t border-white/[0.08] pt-6">
            <p className="font-display text-[11px] uppercase tracking-[0.26em] text-[#7C9BFF]">
              Momentum
            </p>
            <h1 className="font-heading text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-[#E2E8F0]">
              Learn together. Challenge your limits.
            </h1>
            <p className="text-sm text-[#94A3B8] max-w-md leading-relaxed">
              Plan daily focus, compete in synchronized 1v1 quizzes, track real growth, and keep
              every study session under one roof.
            </p>
          </div>
        </motion.div>

        {/* Right: Minimalist Form Panel with Smooth Width, Height & Directional Slide Transition */}
        <motion.div
          layout
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: MA_EASE, layout: { duration: 0.4, ease: MA_EASE } }}
          className={`w-full mx-auto lg:col-span-6 transition-[max-width] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mode === 'register' ? 'max-w-xl' : 'max-w-md lg:ml-auto lg:mr-0'
          }`}
        >
          <motion.div
            layout
            transition={{ layout: { duration: 0.38, ease: MA_EASE } }}
            className="rounded-2xl border border-white/[0.1] bg-[#131A27]/94 p-6 sm:p-8 shadow-[0_24px_64px_rgba(4,8,16,0.65)] relative overflow-hidden"
          >
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#7C9BFF] via-[#6EE7B7] to-[#93AEFF]" />

            {/* Mode Switcher */}
            <div className="relative grid grid-cols-2 border-b border-white/[0.08] mb-7">
              {(
                [
                  { id: 'login', label: 'Sign In', active: mode !== 'register' },
                  { id: 'register', label: 'Create Account', active: mode === 'register' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleModeChange(tab.id)}
                  className={`relative pb-3 text-xs font-display font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                    tab.active ? 'text-[#E2E8F0]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  {tab.label}
                  {tab.active && (
                    <motion.span
                      layoutId="auth-mode-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-x-0 -bottom-px h-[2px] bg-[#7C9BFF]"
                    />
                  )}
                </button>
              ))}
            </div>

          <AnimatePresence mode="wait" initial={false} custom={slideDir}>
            <motion.div
              key={mode}
              custom={slideDir}
              initial={{ opacity: 0, x: slideDir >= 0 ? 28 : -28, scale: 0.99 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: slideDir >= 0 ? -24 : 24, scale: 0.99 }}
              transition={{ duration: 0.28, ease: MA_EASE }}
            >
          {/* Heading */}
          <div className="space-y-1.5 mb-6">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-[#E2E8F0]">
              {mode === 'login' && 'Welcome back'}
              {mode === 'register' && 'Create your account'}
              {mode === 'otp-request' && 'OTP Sign In'}
              {mode === 'otp-verify' && 'Verify OTP Code'}
              {mode === 'forgot' && 'Forgot password'}
              {mode === 'reset' && 'Reset password'}
            </h2>
            <p className="text-xs text-[#94A3B8]">
              {mode === 'login' && 'Sign in to continue to your Momentum workspace.'}
              {mode === 'register' && 'Complete your profile details and verify your email via OTP.'}
              {mode === 'otp-request' && 'Enter your registered email address for instant OTP sign in.'}
              {mode === 'otp-verify' && `Enter the 6-digit verification code sent to ${email}`}
              {mode === 'forgot' && 'Enter your registered email to receive a password reset code.'}
              {mode === 'reset' && `Enter the 6-digit reset code sent to ${email} and choose a new password.`}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Action Feedback Panel */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-[#F29B9B] font-medium flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}
              {success && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="p-3 rounded-xl bg-[#6EE7B7]/12 border border-emerald-500/20 text-xs text-[#6EE7B7] font-medium flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{success}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* REGISTRATION COLUMNS */}
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center h-4">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground leading-none">
                        First Name
                      </label>
                    </div>
                    <div className="relative">
                      <User className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={50}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Enter first name"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center h-4">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground leading-none">
                        Last Name
                      </label>
                    </div>
                    <div className="relative">
                      <User className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        required
                        minLength={1}
                        maxLength={50}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Enter last name"
                      />
                    </div>
                  </div>
                </div>

                {/* Age & Email Row (matching h-4 label rows for exact horizontal alignment) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-start">
                  <div className="space-y-1.5">
                    <div className="flex items-center h-4">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground leading-none">
                        Age (Optional)
                      </label>
                    </div>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="number"
                        min={10}
                        max={120}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="e.g. 22"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center justify-between h-4">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground leading-none">
                        Email ID
                      </label>
                      {emailStatus.state === 'checking' && (
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Loader2 className="w-2.5 h-2.5 animate-spin" /> Checking...
                        </span>
                      )}
                      {emailStatus.state === 'valid' && (
                        <span className="text-[10px] text-[#6EE7B7] font-semibold">
                          ✓ {isOtpVerified ? 'Verified' : 'Available'}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                        <input
                          type="email"
                          required
                          disabled={isOtpVerified}
                          value={email}
                          onChange={(e) => handleEmailInputChange(e.target.value)}
                          className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20 disabled:opacity-70"
                          placeholder="you@gmail.com"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={
                          isSendingOtp ||
                          isOtpVerified ||
                          cooldown > 0 ||
                          !email.trim() ||
                          emailStatus.state === 'invalid' ||
                          emailStatus.state === 'already_registered'
                        }
                        onClick={handleSendRegistrationOtp}
                        className="h-10 px-3.5 rounded-xl bg-[#7C9BFF]/18 hover:bg-[#7C9BFF]/28 border border-[#7C9BFF]/35 text-xs font-bold text-[#E2E8F0] whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                      >
                        {isSendingOtp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isOtpVerified ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#6EE7B7]" />
                            Verified
                          </>
                        ) : cooldown > 0 ? (
                          `${cooldown}s`
                        ) : otpSent ? (
                          'Resend OTP'
                        ) : (
                          'Send OTP'
                        )}
                      </button>
                    </div>
                    {(emailStatus.state === 'invalid' || emailStatus.state === 'already_registered') && (
                      <p className="text-[11px] text-[#F6C87E] pt-0.5 flex items-center gap-1.5">
                        <span>{emailStatus.message}</span>
                        {emailStatus.state === 'already_registered' && (
                          <button
                            type="button"
                            onClick={() => handleModeChange('login')}
                            className="text-primary underline font-bold"
                          >
                            Sign In →
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {/* Email OTP Verification Box */}
                <div
                  className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                    isOtpVerified
                      ? 'bg-[#6EE7B7]/12 border-emerald-500/30'
                      : otpSent
                      ? 'bg-primary/10 border-primary/30'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-primary" />
                      Email OTP Verification
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isOtpVerified
                          ? 'bg-[#6EE7B7]/16 text-[#6EE7B7]'
                          : otpSent
                          ? 'bg-primary/20 text-primary'
                          : 'bg-white/10 text-muted-foreground'
                      }`}
                    >
                      {isOtpVerified ? 'Verified ✓' : otpSent ? 'OTP Sent' : 'Pending'}
                    </span>
                  </div>

                  {!isOtpVerified ? (
                    <>
                      <div className="flex flex-col sm:flex-row items-center gap-2.5">
                        <div className="flex justify-between gap-1.5 w-full sm:flex-1" onPaste={handleOtpPaste}>
                          {otpArray.map((digit, index) => (
                            <input
                              key={index}
                              type="text"
                              inputMode="numeric"
                              maxLength={1}
                              disabled={!otpSent}
                              value={digit}
                              ref={(el) => {
                                otpInputsRef.current[index] = el;
                              }}
                              onChange={(e) => handleOtpInputChange(e.target.value, index)}
                              onKeyDown={(e) => handleOtpKeyDown(e, index)}
                              className="w-full h-10 rounded-xl bg-white/5 border border-white/10 text-sm font-bold text-center text-white focus:outline-none focus:border-[#7C9BFF] transition-colors font-mono focus:ring-2 focus:ring-primary/20 disabled:opacity-40"
                              placeholder="•"
                            />
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={!otpSent || otpCode.length !== 6 || isVerifyingOtp}
                          onClick={handleVerifyRegistrationOtp}
                          className="w-full sm:w-auto h-10 px-4 rounded-xl bg-[#6EE7B7]/16 hover:bg-emerald-500/30 border border-emerald-500/30 text-[#6EE7B7] text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                        >
                          {isVerifyingOtp ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            'Verify OTP'
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {otpSent
                          ? 'Enter the 6-digit OTP code from your email and click Verify OTP.'
                          : 'Click "Send OTP" next to your Email ID to receive your verification code.'}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#6EE7B7] font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Your email ({email}) is verified and ready for account creation.
                    </p>
                  )}
                </div>
              </>
            )}

            {/* General Email Field (Login / OTP Request / Forgot Password) */}
            {(mode === 'login' || mode === 'otp-request' || mode === 'forgot') && (
              <div className="space-y-1">
                <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  {mode === 'login' ? 'Email or Username' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                  <input
                    type={mode === 'login' ? 'text' : 'email'}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 pl-9 pr-4 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                    placeholder={mode === 'login' ? 'email@example.com or username' : 'you@gmail.com'}
                  />
                </div>
              </div>
            )}

            {/* Reset OTP Box */}
            {mode === 'reset' && (
              <div className="space-y-2 py-1">
                <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                  Reset Verification Code
                </label>
                <div className="flex justify-between gap-2" onPaste={handleOtpPaste}>
                  {otpArray.map((digit, index) => (
                    <input
                      key={index}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      ref={(el) => {
                        otpInputsRef.current[index] = el;
                      }}
                      onChange={(e) => handleOtpInputChange(e.target.value, index)}
                      onKeyDown={(e) => handleOtpKeyDown(e, index)}
                      className="w-12 h-11 rounded-xl bg-white/5 border border-white/10 text-lg font-bold text-center text-white focus:outline-none focus:border-[#7C9BFF] transition-colors font-mono"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Password input fields */}
            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      {mode === 'register'
                        ? 'Create Password'
                        : mode === 'reset'
                        ? 'New Password'
                        : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => handleModeChange('otp-request')}
                        className="text-[10px] text-primary hover:underline font-semibold"
                      >
                        Use OTP Login instead
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-10 pl-9 pr-10 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                      placeholder="Minimum 8 characters"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-2.5 text-muted-foreground hover:text-white transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {(mode === 'register' || mode === 'reset') && password.length > 0 && (
                    <div className="pt-1">
                      <AnimatedProgressBar
                        value={passwordStrengthScore}
                        max={100}
                        tone={passwordStrengthTone}
                        heightClass="h-1.5"
                        label="Password strength"
                        sublabel={passwordStrengthLabel}
                        delay={0}
                      />
                    </div>
                  )}
                </div>

                {(mode === 'register' || mode === 'reset') && (
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-[#7C9BFF] transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Re-enter your password"
                      />
                    </div>
                    {confirmPassword.length > 0 && password !== confirmPassword && (
                      <p className="text-[11px] text-[#F6C87E]">Passwords do not match yet</p>
                    )}
                  </div>
                )}

                {mode === 'login' && (
                  <div className="flex items-center justify-between pt-0.5 text-xs">
                    <label className="inline-flex items-center gap-2 text-muted-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-white/20 bg-white/5 text-primary focus:ring-primary/30"
                      />
                      <span>Remember me (30 days)</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleModeChange('forgot')}
                      className="text-primary hover:underline font-semibold"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Standalone OTP Verify Grid (for OTP Login) */}
            {mode === 'otp-verify' && (
              <div className="space-y-3 py-2">
                <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block text-center">
                  Enter 6-Digit Code
                </label>
                <div className="flex justify-between gap-2" onPaste={handleOtpPaste}>
                  {otpArray.map((digit, index) => (
                    <motion.input
                      key={index}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      ref={(el) => {
                        otpInputsRef.current[index] = el;
                      }}
                      onChange={(e) => handleOtpInputChange(e.target.value, index)}
                      onKeyDown={(e) => handleOtpKeyDown(e, index)}
                      whileFocus={{ scale: 1.05, borderColor: '#7C9BFF' }}
                      className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 text-lg font-bold text-center text-white focus:outline-none transition-colors font-mono focus:ring-2 focus:ring-primary/20"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Submit Button */}
            <motion.button
              type="submit"
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              disabled={isLoading || ((mode === 'otp-verify' || mode === 'reset') && otpCode.length !== 6)}
              className="btn-shimmer w-full h-11 rounded-full bg-[#E2E8F0] hover:bg-[#7C9BFF] text-[#0F141E] text-sm font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-4 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  {mode === 'login' && 'Sign In'}
                  {mode === 'register' && 'Complete Registration'}
                  {mode === 'otp-request' && 'Send Verification OTP'}
                  {mode === 'otp-verify' && 'Verify OTP Code'}
                  {mode === 'forgot' && 'Send Reset Code'}
                  {mode === 'reset' && 'Reset Password'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </motion.button>
          </form>

          {/* Interactive Mode Switching Footer */}
          <div className="mt-6 pt-5 border-t border-white/[0.08] text-center text-xs text-[#94A3B8] space-y-2.5">
            {mode === 'login' && (
              <p>
                New to Momentum?{' '}
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className="text-[#7C9BFF] hover:underline font-bold cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            )}

            {mode === 'register' && (
              <p>
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => handleModeChange('login')}
                  className="text-primary hover:underline font-bold"
                >
                  Sign In
                </button>
              </p>
            )}

            {(mode === 'otp-request' || mode === 'forgot') && (
              <p>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => handleModeChange('login')}
                  className="text-primary hover:underline font-bold"
                >
                  Back to Sign In
                </button>
              </p>
            )}

            {(mode === 'otp-verify' || mode === 'reset') && (
              <div className="space-y-2">
                <p>
                  Didn&apos;t receive the code?{' '}
                  <button
                    type="button"
                    disabled={cooldown > 0}
                    onClick={handleResendOtp}
                    className="text-primary hover:underline font-bold disabled:opacity-50 disabled:no-underline"
                  >
                    {cooldown > 0 ? `Resend Code in ${cooldown}s` : 'Resend Code'}
                  </button>
                </p>
                <p>
                  <button
                    type="button"
                    onClick={() => handleModeChange(mode === 'reset' ? 'forgot' : 'otp-request')}
                    className="text-muted-foreground hover:text-white transition-colors"
                  >
                    Change Email Address
                  </button>
                </p>
              </div>
            )}
          </div>
            </motion.div>
          </AnimatePresence>
        </motion.div>

        {/* Minimal Security Notice */}
        <div className="flex justify-center items-center gap-6 mt-5 text-[11px] text-[#94A3B8]">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#7C9BFF]" />
            <span>Authenticated Sessions · Email OTP Verified</span>
          </div>
        </div>
        </motion.div>
      </div>

      {/* Subtle Footer */}
      <div className="relative z-10 max-w-7xl w-full mx-auto pt-4 text-center text-[11px] text-[#94A3B8]/70">
        Momentum — Learn together. Challenge your limits.
      </div>
    </div>
  );
}

export function AuthScreen({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <AuthScreenInner initialMode={initialMode} />
    </Suspense>
  );
}
