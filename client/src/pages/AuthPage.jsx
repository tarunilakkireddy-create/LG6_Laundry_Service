import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, Phone, UserRound, Waves } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../auth.jsx';
import { roleHomePath } from '../rolePaths.js';

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  if (user) return <Navigate to={roleHomePath(user.role)} replace />;

  const update = (event) => setForm((value) => ({ ...value, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const nextUser = isRegister
        ? await register({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password })
        : await login({ email: form.email.trim(), password: form.password });
      const requestedDestination = new URLSearchParams(location.search).get('next');
      const roleHome = roleHomePath(nextUser.role);
      const destination = requestedDestination &&
        (requestedDestination === roleHome ||
          requestedDestination.startsWith(`${roleHome}/`))
        ? requestedDestination
        : roleHome;
      navigate(destination, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-page">
    <div className="auth-left">
      <div className="auth-image-wash" />
      <Brand light />
      <div className="auth-promo">
        <div className="auth-illustration"><div className="auth-laundry-bag"><Waves size={48} /></div><span className="auth-bubble bubble-a" /><span className="auth-bubble bubble-b" /><span className="auth-bubble bubble-c" /></div>
        <div className="eyebrow eyebrow-light">A FRESH START</div>
        <h1>More time for<br />the good stuff.</h1>
        <p>Let us take laundry off your list. Schedule a pickup whenever you're ready.</p>
        <div className="auth-perks"><span><i /> Convenient doorstep pickup</span><span><i /> Clear service and pricing</span><span><i /> Order progress in one place</span></div>
      </div>
      <div className="auth-left-foot">LG-6 LAUNDRY SERVICE <span>·</span> FRESHNESS, DELIVERED</div>
    </div>
    <div className="auth-right">
      <Link to="/" className="back-home"><ArrowLeft size={16} /> Back to home</Link>
      <div className="auth-form-wrap">
        <div className="auth-mobile-brand"><Brand /></div>
        <div className="auth-form-heading"><div className="eyebrow">{isRegister ? 'JOIN THE FRESH SIDE' : 'WELCOME BACK'}</div><h2>{isRegister ? 'Create your account' : 'Good to see you.'}</h2><p>{isRegister ? 'A few details and laundry day looks different.' : 'Sign in to pick up where you left off.'}</p></div>
        {error && <div className="form-alert" role="alert">{error}</div>}
        <form className="auth-form" onSubmit={submit}>
          {isRegister && <label className="field-label">Full name<div className="input-wrap"><UserRound size={17} /><input autoComplete="name" name="name" value={form.name} onChange={update} required minLength={2} placeholder="Your name" /></div></label>}
          {isRegister && <label className="field-label">Phone number<div className="input-wrap"><Phone size={17} /><input autoComplete="tel" type="tel" name="phone" value={form.phone} onChange={update} required placeholder="+91 98765 43210" /></div></label>}
          <label className="field-label">Email address<div className="input-wrap"><Mail size={17} /><input autoComplete="email" type="email" name="email" value={form.email} onChange={update} required placeholder="you@example.com" /></div></label>
          <label className="field-label">Password<div className="input-wrap"><LockKeyhole size={17} /><input autoComplete={isRegister ? 'new-password' : 'current-password'} type={showPassword ? 'text' : 'password'} name="password" value={form.password} onChange={update} required minLength={isRegister ? 8 : 1} placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
          <button className="button button-primary button-submit" type="submit" disabled={busy}>{busy ? <span className="spinner" /> : isRegister ? 'Create account' : 'Sign in'} {!busy && <span>→</span>}</button>
          <p className="auth-privacy"><LockKeyhole size={13} /> Your password is securely protected.</p>
        </form>
        <div className="auth-switch">{isRegister ? 'Already have an account?' : 'New to LG-6?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link></div>
        <p className="auth-role-note">Registration creates a customer account. Admin and delivery staff accounts are managed securely by the service team.</p>
      </div>
      <div className="auth-right-foot">© {new Date().getFullYear()} LG-6 Laundry Service</div>
    </div>
  </div>;
}
