'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStation } from '@/context/StationContext';
import { ROLE_PERMISSIONS } from '@/lib/permissions';
import { UserRole } from '@/types';
import {
  Shield,
  Lock,
  Mail,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
  Compass,
  AlertCircle,
  CheckCircle2,
  User as UserIcon,
  ArrowRight,
  LogOut,
} from 'lucide-react';
import Link from 'next/link';

const ROLES: UserRole[] = [
  'Station Engineer',
  'NCPOR Operations',
  'Logistics Officer',
  'Leadership',
];

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Environment Variables and redeploy.',
  google_cancelled: 'Google sign-in was cancelled.',
  google_invalid_state: 'Security verification failed during Google sign-in. Please try again.',
  google_token_failed: 'Could not exchange Google authorization code. Check your OAuth redirect URI.',
  google_profile_failed: 'Could not retrieve your Google profile information.',
  google_email_unverified: 'Your Google account email must be verified to sign in.',
  google_auth_failed: 'Google sign-in failed. Please try again.',
  auth_secret_missing: 'AUTH_SESSION_SECRET is missing on the server.',
};

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

function LoginPortalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const { allUsers, setCurrentUser } = useStation();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Station Engineer');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(() => {
    const code = searchParams.get('error');
    return code ? OAUTH_ERROR_MESSAGES[code] || 'Authentication failed. Please try again.' : null;
  });
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [activeSession, setActiveSession] = useState<{
    name: string;
    email: string;
    role: UserRole;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (mounted && data?.authenticated && data?.user) {
          setActiveSession(data.user);
        }
      })
      .catch(() => {
        // Static export or offline mode — ignore safely
      });
    fetch('/api/auth/providers', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (mounted && typeof data?.google === 'boolean') {
          setGoogleConfigured(data.google);
        }
      })
      .catch(() => {
        // Static export or offline mode — ignore safely
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Full name must be at least 2 characters.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name: name.trim(), email, password, role };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Authentication failed. Please try again.');
        return;
      }

      if (data?.user) {
        setCurrentUser(data.user);
        setActiveSession(data.user);
      }

      setSuccess(
        mode === 'login'
          ? 'Signed in successfully. Entering Polar Command...'
          : 'Account registered and signed in. Entering Polar Command...'
      );
      router.push(nextPath);
      router.refresh();
    } catch {
      setError('Unable to reach authentication server. Please check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } finally {
      setActiveSession(null);
      setSuccess('You have been logged out.');
      router.refresh();
    }
  }

  function prefillDemoAccount(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('Polar@2026');
    setError(null);
    setSuccess(null);
  }

  return (
    <div className="min-h-[calc(100vh-6rem)] max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col justify-center gap-6">
      {/* Top Brand Header */}
      <div className="polar-card p-6 rounded-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-bl from-cyan-500/15 to-transparent pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-400/50 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#007A9E]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-cyan-500/15 text-cyan-800 border border-cyan-400/30 font-bold">
                  Security Layer • Auth Gateway
                </span>
                <span className="text-[11px] font-mono text-[#36546D]">
                  SIH26060 • NCPOR Polar Operations
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#0F2740]">
                POLAR COMMAND Access Portal
              </h1>
              <p className="text-sm text-[#36546D] mt-1 max-w-2xl">
                Sign in with your operator credentials or register a new station account to access Maitri &amp; Bharati telemetry, digital twins, and actuator controls.
              </p>
            </div>
          </div>

          {activeSession && (
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={nextPath}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs font-mono flex items-center gap-2 transition-all shadow-md"
              >
                Continue as {activeSession.role} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 font-bold text-xs font-mono flex items-center gap-1.5 transition-all"
              >
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Auth Form + Demo Credentials / Security Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Login / Register Form */}
        <div className="lg:col-span-6 polar-card rounded-2xl p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 bg-slate-100/90 border border-slate-200 rounded-xl font-mono text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all ${
                mode === 'login'
                  ? 'bg-white text-[#005B77] shadow-sm border border-cyan-300/60'
                  : 'text-slate-600 hover:text-[#0F2740]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all ${
                mode === 'register'
                  ? 'bg-white text-[#005B77] shadow-sm border border-cyan-300/60'
                  : 'text-slate-600 hover:text-[#0F2740]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> Register
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* Continue with Google OAuth */}
          <div className="space-y-2">
            <a
              href={`/api/auth/google${nextPath !== '/dashboard' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 hover:border-slate-400 text-[#0F2740] font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-sm"
            >
              <GoogleIcon />
              <span>Continue with Google</span>
            </a>
            {googleConfigured === false && (
              <p className="text-[11px] font-mono text-amber-700 text-center">
                Add GOOGLE_CLIENT_ID &amp; GOOGLE_CLIENT_SECRET in Vercel to enable live Google login.
              </p>
            )}
          </div>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink-0 mx-3 text-[11px] font-mono uppercase text-slate-400">
              or continue with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-mono font-bold text-[#0F2740] uppercase">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Kulkarni"
                    autoComplete="name"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F2740] focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-mono font-bold text-[#0F2740] uppercase">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@ncpor.gov.in"
                  autoComplete="email"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F2740] focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-mono font-bold text-[#0F2740] uppercase">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F2740] focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono font-bold text-[#0F2740] uppercase">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F2740] focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-mono font-bold text-[#0F2740] uppercase">
                    Assigned Role (RBAC)
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-[#0F2740] focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 disabled:opacity-60 text-white font-bold text-sm font-mono flex items-center justify-center gap-2 transition-all shadow-lg shadow-sky-500/20"
            >
              {isSubmitting ? (
                <span>Authenticating...</span>
              ) : mode === 'login' ? (
                <>
                  <LogIn className="w-4 h-4" /> Sign In to Command Center
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" /> Create Account &amp; Enter
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 font-mono text-center pt-1">
            Protected by scrypt password hashing &amp; HMAC-SHA256 HttpOnly session cookies.
          </p>
        </div>

        {/* Right: Quick-Fill Demo Directory + Role Summary */}
        <div className="lg:col-span-6 space-y-4">
          <div className="polar-glass-dark p-5 rounded-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-bold text-white font-mono uppercase tracking-wider">
                  Seeded Demo Operator Accounts
                </h2>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                Password: Polar@2026
              </span>
            </div>

            <p className="text-xs text-slate-300">
              Click any operator profile below to pre-fill the sign-in form, or switch to the <strong>Register</strong> tab to create your own account.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {allUsers.map((user) => {
                const permissions = ROLE_PERMISSIONS[user.role];
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => prefillDemoAccount(user.email)}
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-cyan-400/50 text-left transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                        {user.role}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-white">{user.name}</div>
                    <div className="text-[11px] font-mono text-slate-300 truncate">{user.email}</div>
                    <div className="mt-2 pt-2 border-t border-white/10 text-[10px] font-mono text-slate-400 flex justify-between">
                      <span>{permissions.canEditDashboard ? 'Read/Write' : 'Read-Only'}</span>
                      <span>
                        {permissions.canApproveRequisition
                          ? 'Approve Req'
                          : permissions.canCreateRequisition
                            ? 'Create Req'
                            : 'View Only'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="polar-card p-4 rounded-2xl text-xs text-[#36546D] space-y-1.5">
            <div className="font-mono font-bold text-[#0F2740] uppercase text-[11px]">
              Dual Security Architecture
            </div>
            <p>
              <strong>Web Operators</strong> authenticate via email/password and an <code>HttpOnly</code> signed session cookie enforced by Next.js Edge Middleware.
            </p>
            <p>
              <strong>Hardware Gateways</strong> authenticate separately via <code>HARDWARE_API_KEY</code> on <code>POST /api/stations/[id]/telemetry</code> and <code>/api/stations/[id]/commands</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center font-mono text-xs text-[#36546D]">
          Loading authentication gateway...
        </div>
      }
    >
      <LoginPortalContent />
    </Suspense>
  );
}
