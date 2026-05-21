import React from "react";
import { useState } from 'react';
import { useAuthStore } from '../../store/authSlice';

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
        <input placeholder="Create a new password" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength="6" required />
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
      <input placeholder="Enter your password" type="password" value={password} onChange={e => setPassword(e.target.value)} required />
    </label>
    <button type="button" className="auth-forgot" onClick={sendResetCode} disabled={loading}>{pendingAction === 'reset' ? 'Sending code...' : 'Forgot password?'}</button>
    <button disabled={loading}>{pendingAction === 'login' ? 'Signing in...' : 'Sign In'}</button>
    <div className="social-auth">
      <button type="button" onClick={() => loginWithProvider('google')}>Continue with Google</button>
    </div>
    <p>Don't have an account? <button type="button" className="auth-link" onClick={switchMode}>Create one</button></p>
  </form></div>;
}
