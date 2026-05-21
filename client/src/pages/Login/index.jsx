import React from "react";
import { useState } from 'react';
import { useAuthStore } from '../../store/authSlice';

function EyeIcon({ hidden }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {hidden ? <>
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.3A10.8 10.8 0 0 1 12 5c5 0 8.5 4.4 9.6 6.2a1.5 1.5 0 0 1 0 1.6 17 17 0 0 1-2.4 3" />
      <path d="M6.5 6.5A16.9 16.9 0 0 0 2.4 11.2a1.5 1.5 0 0 0 0 1.6C3.5 14.6 7 19 12 19c1.1 0 2.1-.2 3-.6" />
    </> : <>
      <path d="M2.4 11.2a1.5 1.5 0 0 0 0 1.6C3.5 14.6 7 19 12 19s8.5-4.4 9.6-6.2a1.5 1.5 0 0 0 0-1.6C20.5 9.4 17 5 12 5s-8.5 4.4-9.6 6.2Z" />
      <circle cx="12" cy="12" r="3" />
    </>}
  </svg>;
}

export default function Login({ switchMode }) {
  const login = useAuthStore(s => s.login);
  const loginWithProvider = useAuthStore(s => s.loginWithProvider);
  const requestPasswordReset = useAuthStore(s => s.requestPasswordReset);
  const verifyPasswordResetCode = useAuthStore(s => s.verifyPasswordResetCode);
  const resetPassword = useAuthStore(s => s.resetPassword);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetStep, setResetStep] = useState('sign-in');
  const [pendingAction, setPendingAction] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const loading = Boolean(pendingAction);

  async function submit(e) {
    e.preventDefault();
    setPendingAction('login');
    setError('');
    setMessage('');
    try {
      await login(email, password);
    } catch (err) {
      const resetCodeSent = Boolean(err.response?.data?.errors?.resetCodeSent);
      setError(err.response?.data?.message || 'Login failed');
      if (resetCodeSent) {
        setResetStep('code');
        setMessage('Check your registered email for the verification code.');
      }
    } finally {
      setPendingAction('');
    }
  }

  async function sendResetCode() {
    if (!email.trim()) {
      setError('Enter your registered email first.');
      setMessage('');
      return;
    }

    setPendingAction('reset');
    setError('');
    setMessage('');
    try {
      await requestPasswordReset(email);
      setResetStep('code');
      setMessage('Verification code sent to your registered email.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send verification code');
    } finally {
      setPendingAction('');
    }
  }

  async function verifyCode(e) {
    e.preventDefault();
    setPendingAction('verify');
    setError('');
    setMessage('');
    try {
      const data = await verifyPasswordResetCode(email, code);
      setResetStep('new-password');
      setMessage(data.message || 'Code verified. Create a new password.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not verify code');
    } finally {
      setPendingAction('');
    }
  }

  async function submitNewPassword(e) {
    e.preventDefault();
    setPendingAction('update');
    setError('');
    setMessage('');
    try {
      const data = await resetPassword(email, code, newPassword);
      setPassword('');
      setCode('');
      setNewPassword('');
      setResetStep('sign-in');
      setMessage(data.message || 'Password updated. Sign in with your new password.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update password');
    } finally {
      setPendingAction('');
    }
  }

  function backToSignIn() {
    setResetStep('sign-in');
    setCode('');
    setNewPassword('');
    setError('');
    setMessage('');
  }

  if (resetStep === 'code') {
    return <div className="auth"><form onSubmit={verifyCode}>
      <h1>Verify Code</h1>
      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}
      <label>
        Email
        <input placeholder="you@example.com" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
      </label>
      <label>
        Verification Code
        <input placeholder="Enter the 6-digit code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} required />
      </label>
      <button disabled={loading}>{pendingAction === 'verify' ? 'Checking...' : 'Verify Code'}</button>
      <div className="auth-reset-actions">
        <button type="button" className="auth-link" onClick={sendResetCode} disabled={loading}>{pendingAction === 'reset' ? 'Sending...' : 'Resend code'}</button>
        <button type="button" className="auth-link" onClick={backToSignIn} disabled={loading}>Back to sign in</button>
      </div>
    </form></div>;
  }

  if (resetStep === 'new-password') {
    return <div className="auth"><form onSubmit={submitNewPassword}>
      <h1>New Password</h1>
      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}
      <label>
        New Password
        <span className="password-control">
          <input placeholder="Create a new password" type={showNewPassword ? 'text' : 'password'} value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength="6" required />
          <button type="button" className="password-toggle" onClick={() => setShowNewPassword(value => !value)} aria-label={showNewPassword ? 'Hide password' : 'Show password'}>
            <EyeIcon hidden={showNewPassword} />
          </button>
        </span>
      </label>
      <button disabled={loading}>{pendingAction === 'update' ? 'Updating...' : 'Update Password'}</button>
      <div className="auth-reset-actions">
        <button type="button" className="auth-link" onClick={() => setResetStep('code')} disabled={loading}>Change code</button>
        <button type="button" className="auth-link" onClick={backToSignIn} disabled={loading}>Back to sign in</button>
      </div>
    </form></div>;
  }

  return <div className="auth"><form onSubmit={submit}>
    <h1>Sign In</h1>
    {error && <p className="error">{error}</p>}
    {message && <p className="success">{message}</p>}
    <label>
      Email
      <input placeholder="you@example.com" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
    </label>
    <label>
      Password
      <span className="password-control">
        <input placeholder="Enter your password" type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required />
        <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
          <EyeIcon hidden={showPassword} />
        </button>
      </span>
    </label>
    <button type="button" className="auth-forgot" onClick={sendResetCode} disabled={loading}>{pendingAction === 'reset' ? 'Sending code...' : 'Forgot password?'}</button>
    <button disabled={loading}>{pendingAction === 'login' ? 'Signing in...' : 'Sign In'}</button>
    <div className="social-auth">
      <button type="button" onClick={() => loginWithProvider('google')}>Continue with Google</button>
    </div>
    <p>Don't have an account? <button type="button" className="auth-link" onClick={switchMode}>Create one</button></p>
  </form></div>;
}
