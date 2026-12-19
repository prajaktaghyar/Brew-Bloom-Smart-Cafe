import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import Logo from '../components/Logo.jsx';
import { WAITERS } from '../data.js';

export default function Login() {
  const { login } = useApp();
  const nav = useNavigate();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    const res = await login(u, p);
    setLoading(false);
    if (res.ok) nav('/');
    else setErr(res.error || 'Username or password is incorrect.');
  };

  return (
    <div className="login">
      <div className="login-side">
        <Logo light />
        <h2>Every table, one tap away.</h2>
        <p>Claim your zone, watch the calls come in, and keep service moving.</p>
      </div>
      <form className="login-form card" onSubmit={submit}>
        <Logo />
        <h2>Waiter sign in</h2>
        <label>Username<input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn btn-primary btn-lg" disabled={loading}>
          <LogIn size={18} /> {loading ? 'Signing in...' : 'Sign in'}
        </button>
        <div className="demo-box">
          <small className="muted">Demo accounts (password: cafe123)</small>
          {WAITERS.map((w) => (
            <button type="button" key={w.id} className="link-btn" onClick={() => { setU(w.username); setP(w.password); setErr(''); }}>
              {w.username} – {w.name}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
