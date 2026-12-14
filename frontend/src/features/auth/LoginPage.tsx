import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { authApi } from '@/services/api';
import { loginDestination, safeReturnTo } from './returnTo';
import { useAuthStore } from '@/store';
import { resetSessionState } from '@/utils/sessionReset';
import { OAuthButtons } from './OAuthButtons';
import { SignInFrame } from './SignInFrame';
import {
  authErrorClassName,
  authFormClassName,
  authInputClassName,
  authLabelClassName,
  authSubmitClassName,
} from './AuthPageShell';

interface LoginFormProps {
  returnTo?: string;
  showSignupPrompt?: boolean;
  standalone?: boolean;
}

export function LoginForm({ returnTo = '/projects', showSignupPrompt = true, standalone = false }: LoginFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setUser } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await authApi.login(email, password);
      resetSessionState(queryClient);
      setUser(result.user);
      toast.success(`Welcome back, ${result.user.full_name || result.user.email}!`);
      navigate(safeReturnTo(returnTo), { replace: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      if (typeof detail === 'string' && detail.trim()) {
        setError(detail);
      } else if (err?.code === 'ERR_NETWORK' || !err?.response) {
        setError('City Prompt could not connect. Check your connection and try signing in again.');
      } else {
        setError('Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className={authFormClassName}>
        {error && <div role="alert" className={authErrorClassName}>{error}</div>}

        <div>
          <label htmlFor="email" className={authLabelClassName}>
            Email
          </label>
          <input
            id="email"
            autoComplete="username"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={authInputClassName}
            placeholder="you@example.com"
          />
        </div>

        <div>
          <div className="signin-label mb-1 flex items-center justify-between">
            <label htmlFor="password" className={authLabelClassName}>
              Password
            </label>
            <Link to="/forgot-password" className="text-xs font-black uppercase text-[#0aa6a6] hover:text-[#151515]">
              {standalone ? 'Forgot password?' : 'Forgot?'}
            </Link>
          </div>
          <div className="signin-password relative">
            <input
              id="password"
              autoComplete="current-password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${authInputClassName} pr-10`}
              placeholder={standalone ? undefined : 'Min 8 characters'}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#151515]/45 hover:text-[#151515]"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className={authSubmitClassName} aria-busy={loading} aria-label={loading ? 'Signing in…' : undefined}>
          {loading ? <Loader2 size={16} className="animate-spin" /> : 'Sign in'}
        </button>

        {standalone ? <div className="signin-divider">or</div> : <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t-2 border-[#151515]" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white px-3 font-black text-[#151515]/45">or</span>
          </div>
        </div>}

        <OAuthButtons returnTo={returnTo} />
      </form>

      {showSignupPrompt && (
        <p className="mt-5 text-center text-sm font-semibold text-[#151515]/60">
          Don't have an account?{' '}
          <Link to={`/register?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`} className="font-black text-[#0aa6a6] hover:text-[#151515]">
            Sign up
          </Link>
        </p>
      )}
    </>
  );
}

export function LoginPage() {
  const from = loginDestination(useLocation());
  const { isLoading, isAuthenticated } = useAuthStore();

  if (isLoading) return <main className="signin-page" role="status">Loading City Prompt…</main>;
  if (isAuthenticated) return <Navigate replace to={from} />;

  return (
    <SignInFrame>
      <LoginForm returnTo={from} standalone />
    </SignInFrame>
  );
}
