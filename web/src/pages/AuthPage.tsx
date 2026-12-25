import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { SdLogo } from '../components/Icons';
import type { User } from '../types';

interface AuthPageProps {
  onAuthenticated: (user: User) => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [orgName, setOrgName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result =
        mode === 'signup'
          ? await api.signup({ orgName, name, email, password })
          : await api.login({ email, password });
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-card">
      <div className="auth-brand">
        <SdLogo size={36} />
        <h1>SliqDesk</h1>
      </div>
      <p>
        {mode === 'login'
          ? 'Sign in to your organization support desk.'
          : 'Create a new organization and Admin account.'}
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
        {mode === 'signup' && (
          <>
            <label>
              Organization name
              <input
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Acme Support"
              />
            </label>
            <label>
              Your name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
              />
            </label>
          </>
        )}

        <label>
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </label>

        <label>
          Password
          <input
            type="password"
            required
            minLength={mode === 'signup' ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
          />
        </label>

        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create organization'}
        </button>
      </form>

      <p className="muted" style={{ marginTop: '1rem', marginBottom: 0 }}>
        {mode === 'login' ? 'Need a new organization? ' : 'Already have an account? '}
        <button
          type="button"
          className="inline-link"
          onClick={() => {
            setMode(mode === 'login' ? 'signup' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? 'Sign up' : 'Log in'}
        </button>
      </p>
    </main>
  );
}
