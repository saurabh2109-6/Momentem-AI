'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Lock,
  User,
  Calendar,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Swords,
  Flame,
  Trophy,
  Zap,
  GraduationCap,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/utils/api';
import {
  AuroraBackground,
  AnimatedProgressBar,
  SpotlightCard,
} from '@/components/ui/MotionPrimitives';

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
    return 'Backend server is offline. Please make sure the server is running on port 3001.';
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

  const handleModeChange = (newMode: AuthMode) => {
    setMode(newMode);
    setError(null);
    setSuccess(null);
    if (newMode === 'otp-verify' || newMode === 'reset') {
      setOtpArray(Array(6).fill(''));
      setOtpCode('');
      setTimeout(() => otpInputsRef.current[0]?.focus(), 100);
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
        setSuccess('Registration complete! Taking you to StudyMate & Dashboard...');
        setTimeout(() => {
          router.replace('/studymate');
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
    <div className="relative isolate min-h-screen flex flex-col justify-between px-4 sm:px-6 lg:px-10 py-6 overflow-x-hidden bg-[#030612]">
      <AuroraBackground variant="auth" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dot-matrix opacity-25 mask-radial-fade z-0"
      />

      {/* Top Navigation Bar */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-20 max-w-6xl w-full mx-auto flex items-center justify-between gap-4 mb-6"
      >
        <Link href="/" className="inline-flex items-center gap-2.5 group">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-sky-400 font-black text-white shadow-lg shadow-indigo-500/30 animate-pulse-glow group-hover:scale-105 transition-transform">
            M
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-extrabold tracking-tight text-white">
              MOMENTUM
            </span>
            <span className="block text-[10px] text-slate-400">
              Planner &amp; AI Study
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-all group"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
            Home
          </Link>
        </div>
      </motion.div>

      {/* Main Split Showcase + Auth Container */}
      <div className="relative z-10 max-w-6xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center my-auto py-4">
        {/* Left Animated Product & Gaming Showcase (Desktop) */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="hidden lg:flex lg:col-span-6 flex-col space-y-6 pr-2"
        >
          <div className="inline-flex w-fit items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-400/25 text-xs font-semibold text-indigo-200 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span>AI Quizzes · Live 1v1 Battles · XP System</span>
          </div>

          <h1 className="text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.08] text-white">
            Plan your day.
            <br />
            <span className="gradient-text-kinetic">Dominate every exam.</span>
          </h1>

          <p className="text-sm xl:text-base text-slate-400 leading-relaxed max-w-lg">
            One unified workspace combining daily progress bars, streak gamification,
            AI-generated quizzes, real-time Socket.IO battles, and end-to-end encrypted friend chat.
          </p>

          {/* Animated Floating Gaming & XP Showcase Cards */}
          <div className="relative space-y-3.5 pt-2">
            {/* Live XP Level Progress Card */}
            <SpotlightCard
              className="p-4 animate-float-slow"
              spotlightColor="rgba(168, 85, 247, 0.25)"
            >
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500/30 to-indigo-500/30 border border-purple-400/40 flex items-center justify-center text-purple-300">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      Level 12 · Arena Scholar
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                        TOP 5%
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Earn XP from daily goals, Solo quizzes &amp; battle victories
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs font-bold text-orange-300 bg-orange-500/10 border border-orange-400/25 px-2.5 py-1 rounded-full shrink-0">
                  <Flame className="w-3.5 h-3.5" /> 14d
                </div>
              </div>
              <AnimatedProgressBar
                value={82}
                max={100}
                tone="primary"
                label="Season XP Progress"
                sublabel="2,420 / 2,500 XP"
                delay={0.25}
              />
            </SpotlightCard>

            {/* Live 1v1 Battle Arena Card */}
            <SpotlightCard
              className="p-4 ml-6 animate-float-delayed"
              spotlightColor="rgba(56, 189, 248, 0.24)"
            >
              <div className="flex items-center justify-between text-xs mb-2.5">
                <span className="inline-flex items-center gap-1.5 font-bold text-sky-300">
                  <Swords className="w-3.5 h-3.5" /> Live 1v1 Quiz Battle
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
                  ● Synced Clock
                </span>
              </div>
              <div className="grid grid-cols-3 items-center gap-2 text-center">
                <div className="p-2 rounded-xl bg-white/[0.04] border border-white/10">
                  <p className="text-[10px] text-slate-400">You</p>
                  <p className="text-sm font-extrabold font-mono text-indigo-300">145 pts</p>
                </div>
                <span className="text-[11px] font-black tracking-widest text-fuchsia-300">
                  VS
                </span>
                <div className="p-2 rounded-xl bg-white/[0.04] border border-white/10">
                  <p className="text-[10px] text-slate-400">Rival</p>
                  <p className="text-sm font-extrabold font-mono text-sky-300">120 pts</p>
                </div>
              </div>
              <div className="mt-3">
                <AnimatedProgressBar
                  value={68}
                  max={100}
                  tone="cyan"
                  heightClass="h-1.5"
                  label="Question 7 / 10"
                  sublabel="12s left"
                  delay={0.45}
                />
              </div>
            </SpotlightCard>
          </div>

          {/* Mini Feature Badges */}
          <div className="flex flex-wrap gap-2 pt-1">
            {[
              { icon: GraduationCap, text: '10+ Exam Presets' },
              { icon: Trophy, text: 'Global Leaderboards' },
              { icon: ShieldCheck, text: 'OTP + JWT Secured' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <span
                  key={item.text}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] font-medium text-slate-300"
                >
                  <Icon className="w-3.5 h-3.5 text-primary" />
                  {item.text}
                </span>
              );
            })}
          </div>
        </motion.div>

        {/* Right Glassmorphic Animated Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className={`w-full mx-auto lg:col-span-6 transition-all duration-300 ${
            mode === 'register' ? 'max-w-xl' : 'max-w-md lg:ml-auto lg:mr-0'
          }`}
        >
          {/* Mobile Back Link */}
          <Link
            href="/"
            className="sm:hidden inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-white transition-colors mb-4 group"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
            Back to home
          </Link>

          <div className="glass-surface-elevated p-6 sm:p-8 rounded-3xl relative overflow-hidden">
            {/* Animated Top Beam Highlight */}
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-indigo-400 via-purple-400 to-transparent animate-gradient-x" />
            <div className="absolute -top-12 -right-12 w-36 h-36 bg-primary/20 rounded-full blur-[50px] pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 w-36 h-36 bg-sky-500/15 rounded-full blur-[50px] pointer-events-none" />

            {/* Mode Tabs (Sign In / Register) with Framer Motion sliding pill */}
            <div className="relative grid grid-cols-2 p-1 rounded-2xl bg-white/[0.04] border border-white/10 mb-6">
              {(
                [
                  { id: 'login', label: 'Sign In', active: mode !== 'register' },
                  { id: 'register', label: 'Register', active: mode === 'register' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleModeChange(tab.id)}
                  className={`relative py-2.5 rounded-xl text-xs font-bold transition-colors z-10 ${
                    tab.active ? 'text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.active && (
                    <motion.span
                      layoutId="auth-mode-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 shadow-lg shadow-indigo-500/30 -z-10"
                    />
                  )}
                  {tab.label}
                </button>
              ))}
            </div>

          {/* Icon Header */}
          <div className="text-center space-y-1.5 mb-6">
            <div className="inline-flex w-11 h-11 rounded-2xl bg-gradient-to-tr from-primary to-secondary items-center justify-center font-bold text-lg text-white shadow-lg shadow-primary/20 mb-1">
              M
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-white">
              {mode === 'login' && 'Welcome Back'}
              {mode === 'register' && 'Create Your Account'}
              {mode === 'otp-request' && 'OTP Sign In'}
              {mode === 'otp-verify' && 'Verify OTP Code'}
              {mode === 'forgot' && 'Forgot Password'}
              {mode === 'reset' && 'Reset Password'}
            </h2>
            <p className="text-xs text-muted-foreground px-4">
              {mode === 'login' && 'Log in to access Momentum Planner & StudyMate AI'}
              {mode === 'register' && 'Complete your profile details and verify your email via OTP'}
              {mode === 'otp-request' && 'Enter your registered email address for instant OTP sign in'}
              {mode === 'otp-verify' && `Enter the 6-digit verification code sent to ${email}`}
              {mode === 'forgot' && 'Enter your registered email to receive a password reset OTP'}
              {mode === 'reset' && `Enter the 6-digit reset code sent to ${email} and choose a new password`}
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
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 font-medium flex items-start gap-2"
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
                  className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 font-medium flex items-start gap-2"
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
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      First Name
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={50}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Saurabh"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      Last Name
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        required
                        minLength={1}
                        maxLength={50}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Chakarvarti"
                      />
                    </div>
                  </div>
                </div>

                {/* Age & Email Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-start">
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      Age (Optional)
                    </label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                      <input
                        type="number"
                        min={10}
                        max={120}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="e.g. 22"
                      />
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                        Email ID
                      </label>
                      {emailStatus.state === 'checking' && (
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Loader2 className="w-2.5 h-2.5 animate-spin" /> Checking...
                        </span>
                      )}
                      {emailStatus.state === 'valid' && (
                        <span className="text-[10px] text-emerald-400 font-semibold">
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
                          className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20 disabled:opacity-70"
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
                        className="h-10 px-3.5 rounded-xl bg-primary/20 hover:bg-primary/30 border border-primary/30 text-xs font-bold text-white whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                      >
                        {isSendingOtp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isOtpVerified ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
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
                      <p className="text-[11px] text-amber-400 pt-0.5 flex items-center gap-1.5">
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
                      ? 'bg-emerald-500/10 border-emerald-500/30'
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
                          ? 'bg-emerald-500/20 text-emerald-300'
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
                              className="w-full h-10 rounded-xl bg-white/5 border border-white/10 text-sm font-bold text-center text-white focus:outline-none focus:border-primary transition-colors font-mono focus:ring-2 focus:ring-primary/20 disabled:opacity-40"
                              placeholder="•"
                            />
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={!otpSent || otpCode.length !== 6 || isVerifyingOtp}
                          onClick={handleVerifyRegistrationOtp}
                          className="w-full sm:w-auto h-10 px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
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
                    <p className="text-xs text-emerald-400 font-medium flex items-center gap-1.5">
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
                    className="w-full h-10 pl-9 pr-4 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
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
                      className="w-12 h-11 rounded-xl bg-white/5 border border-white/10 text-lg font-bold text-center text-white focus:outline-none focus:border-primary transition-colors font-mono"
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
                      className="w-full h-10 pl-9 pr-10 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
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
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors focus:ring-1 focus:ring-primary/20"
                        placeholder="Re-enter your password"
                      />
                    </div>
                    {confirmPassword.length > 0 && password !== confirmPassword && (
                      <p className="text-[11px] text-amber-400">Passwords do not match yet</p>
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
                      whileFocus={{ scale: 1.05, borderColor: '#6366f1' }}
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
              className="btn-shimmer w-full h-11 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 animate-gradient-x text-white text-sm font-bold flex items-center justify-center gap-1.5 transition-shadow hover:shadow-[0_0_28px_rgba(124,92,255,0.45)] disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/25 mt-4 cursor-pointer"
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
          <div className="mt-6 pt-5 border-t border-white/5 text-center text-xs text-muted-foreground space-y-2.5">
            {mode === 'login' && (
              <p>
                New to Momentum &amp; StudyMate AI?{' '}
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className="text-primary hover:underline font-bold"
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
        </div>

        {/* Security Footer Badges */}
        <div className="flex justify-center items-center gap-6 mt-6 text-[10px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>End-to-End Encrypted</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Momentum AI Study Engine</span>
          </div>
        </div>
        </motion.div>
      </div>

      {/* Subtle Footer */}
      <div className="relative z-10 max-w-6xl w-full mx-auto pt-4 text-center text-[11px] text-slate-500">
        Momentum — Daily Planner, AI Study &amp; Quiz Arena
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
