import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Turnstile } from '@marsidev/react-turnstile';
import { supabase } from '../supabaseClient';
import { MdArrowBack, MdWarning } from 'react-icons/md';

export default function SignupPage() {
  const navigate = useNavigate();
  const turnstileRef = useRef(null);

  const [formData, setFormData] = useState({ fullName: '', email: '' });
  const [otpToken, setOtpToken] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [captchaToken, setCaptchaToken] = useState(null);

  useEffect(() => {
    let timer;
    if (isOtpSent && countdown > 0) {
      timer = setInterval(() => setCountdown(c => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [isOtpSent, countdown]);

  const resetCaptcha = () => {
    setCaptchaToken(null);
    turnstileRef.current?.reset();
  };

  const handleBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/map');
    }
  };

  const handleGoogleSignIn = async () => {
    if (!agreedToTerms) {
      setErrorMsg('Please agree to the Terms of Service & Privacy Policy to continue.');
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/map` }
    });
    if (error) alert("Google Sign-In Error: " + error.message);
  };

  const handleRegister = async (e) => {
    if (e) e.preventDefault();
    if (!agreedToTerms) {
      setErrorMsg('Please agree to the Terms of Service & Privacy Policy to continue.');
      return;
    }
    if (!captchaToken) {
      setErrorMsg('Please complete the security check.');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: formData.email,
        options: {
          captchaToken
        }
      });

      if (authError) throw new Error(authError.message);

      setIsOtpSent(true);
      setCountdown(60);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      resetCaptcha();
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (otpToken.length < 6) return;

    setIsLoading(true);
    setErrorMsg('');
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: formData.email,
        token: otpToken,
        type: 'email'
      });

      if (error) throw new Error("Invalid or expired code.");
      if (!data.user) throw new Error("Verification failed.");

      const { error: updateError } = await supabase.auth.updateUser({
        data: {
          full_name: formData.fullName,
          terms_accepted_at: new Date().toISOString()
        }
      });

      if (updateError) console.error("Could not update name:", updateError);

      navigate('/map');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePinChange = (e) => {
    const val = e.target.value.replace(/\D/g, '');
    if (val.length <= 6) {
      setOtpToken(val);
      setErrorMsg('');
    }
  };

  const isSubmitDisabled = isLoading || !formData.email || !formData.fullName || !agreedToTerms || !captchaToken;

  return (
    <>
      <style>{`
        .auth-container {
          min-height: 100vh;
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg-color);
          font-family: var(--font-main);
          padding: 16px;
          box-sizing: border-box;
        }
        .auth-card {
          background-color: var(--surface-color);
          padding: 38px 28px;
          border-radius: 20px;
          border: 1px solid var(--border-color);
          box-shadow: 0 10px 30px rgba(0,0,0,0.08);
          width: 100%;
          max-width: 400px;
          min-height: 600px;
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
        }
        .auth-input {
          width: 100%;
          padding: 9px 12px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          font-size: 13.5px;
          box-sizing: border-box;
          outline: none;
          background-color: var(--bg-color);
          color: var(--text-main);
        }
        .turnstile-wrap {
          display: flex;
          justify-content: center;
          width: 100%;
          min-height: 65px;
          overflow: hidden;
        }
        @media (max-width: 480px) {
          .auth-container {
            padding: 16px;
            align-items: center;
          }
          .auth-card {
            max-width: 100%;
            min-height: auto;
            border-radius: 18px;
            padding: 22px 20px;
          }
          .auth-input {
            font-size: 16px;
            padding: 10px 14px;
          }
        }
      `}</style>

      <div className="auth-container">
        <div className="auth-card">

          <button onClick={handleBack} style={{ background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontWeight: 'bold', fontSize: '13px', marginBottom: '12px', width: 'fit-content' }}>
            <MdArrowBack size={17} /> Back
          </button>

          <h2 style={{ margin: '0 0 4px 0', color: 'var(--text-main)', fontSize: '22px', fontWeight: '900', letterSpacing: '-0.5px' }}>Join the Community</h2>
          <p style={{ margin: '0 0 14px 0', color: 'var(--text-muted)', fontSize: '13.5px', lineHeight: '1.35' }}>Create an account to save places and leave reviews.</p>

          {errorMsg && (
            <div style={{ padding: '8px 12px', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: '#EF4444', borderRadius: '9px', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '12px', fontWeight: 'bold', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MdWarning size={16} style={{ flexShrink: 0 }} /> {errorMsg}
            </div>
          )}

          {!isOtpSent ? (
            <>
              <button onClick={handleGoogleSignIn} style={{ width: '100%', padding: '9px', backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', borderRadius: '9px', cursor: 'pointer', fontWeight: '600', fontSize: '13px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', transition: 'all 0.2s', marginBottom: '12px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                <svg width="17" height="17" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                Sign up with Google
              </button>

              <div style={{ display: 'flex', alignItems: 'center', margin: '10px 0' }}>
                <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-color)' }}></div>
                <span style={{ padding: '0 20px', color: 'var(--text-muted)', fontSize: '10.5px', fontWeight: 'bold', letterSpacing: '0.5px' }}>OR CONTINUE WITH EMAIL</span>
                <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-color)' }}></div>
              </div>

              <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 'bold', color: 'var(--text-muted)', marginBottom: '4px' }}>FULL NAME</label>
                  <input type="text" required value={formData.fullName} onChange={(e) => setFormData({...formData, fullName: e.target.value})} placeholder="e.g., Juan Dela Cruz" className="auth-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 'bold', color: 'var(--text-muted)', marginBottom: '4px' }}>EMAIL ADDRESS</label>
                  <input type="email" required placeholder="name@example.com" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} className="auth-input" />
                </div>

                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12px', color: 'var(--text-muted)', cursor: 'pointer', lineHeight: '1.35', marginTop: '2px' }}>
                  <input
                    type="checkbox"
                    checked={agreedToTerms}
                    onChange={(e) => {
                      setAgreedToTerms(e.target.checked);
                      if (e.target.checked) setErrorMsg('');
                    }}
                    style={{ marginTop: '2px', accentColor: 'var(--brand-primary)', cursor: 'pointer', flexShrink: 0 }}
                  />
                  <span>
                    I agree to LocalLook's{' '}
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{ color: 'var(--brand-primary)', fontWeight: '700', textDecoration: 'none' }}
                    >
                      Terms of Service & Privacy Policy
                    </a>.
                  </span>
                </label>

                <div className="turnstile-wrap">
                  <Turnstile
                    ref={turnstileRef}
                    siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
                    onSuccess={(token) => setCaptchaToken(token)}
                    onExpire={() => setCaptchaToken(null)}
                    onError={() => setCaptchaToken(null)}
                    options={{ theme: 'dark', size: 'flexible' }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitDisabled}
                  style={{
                    padding: '10px',
                    backgroundColor: isSubmitDisabled ? 'var(--border-color)' : 'var(--brand-primary)',
                    color: isSubmitDisabled ? 'var(--text-muted)' : 'white',
                    border: 'none',
                    borderRadius: '9px',
                    cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
                    fontWeight: 'bold',
                    fontSize: '13.5px',
                    transition: 'all 0.2s'
                  }}
                >
                  {isLoading ? 'Sending Code...' : 'Create Account'}
                </button>
              </form>
            </>
          ) : (
            <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ backgroundColor: 'var(--surface-hover)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                <h3 style={{ margin: '0 0 4px 0', color: 'var(--text-main)', fontSize: '14px', fontWeight: '800' }}>Verify your email</h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '13px', lineHeight: '1.4' }}>
                  We sent a 6-digit code to <strong style={{color: 'var(--brand-primary)'}}>{formData.email}</strong>.
                </p>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 'bold', color: 'var(--text-muted)', marginBottom: '5px', textAlign: 'center' }}>CONFIRMATION CODE</label>
                <input type="text" inputMode="numeric" required value={otpToken} onChange={handlePinChange} placeholder="000000" maxLength={6} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '2px solid var(--border-color)', fontSize: '22px', letterSpacing: '10px', textAlign: 'center', boxSizing: 'border-box', outline: 'none', fontWeight: '900', color: 'var(--text-main)', backgroundColor: 'var(--bg-color)' }} autoFocus />
              </div>

              <button type="submit" disabled={isLoading || otpToken.length < 6} style={{ padding: '11px', backgroundColor: (isLoading || otpToken.length < 6) ? 'var(--border-color)' : '#10b981', color: (isLoading || otpToken.length < 6) ? 'var(--text-muted)' : 'white', border: 'none', borderRadius: '10px', cursor: (isLoading || otpToken.length < 6) ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '14px', transition: 'all 0.2s', boxShadow: (isLoading || otpToken.length < 6) ? 'none' : '0 4px 10px rgba(16, 185, 129, 0.2)' }}>
                {isLoading ? 'Verifying...' : 'Verify & Continue'}
              </button>

              <div style={{ textAlign: 'center', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {countdown > 0 ? (
                  <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: '600' }}>
                    Resend code in {countdown}s
                  </span>
                ) : (
                  <>
                    <div className="turnstile-wrap">
                      <Turnstile
                        ref={turnstileRef}
                        siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
                        onSuccess={(token) => setCaptchaToken(token)}
                        onExpire={() => setCaptchaToken(null)}
                        onError={() => setCaptchaToken(null)}
                        options={{ theme: 'dark', size: 'flexible' }}
                      />
                    </div>
                    <button type="button" onClick={handleRegister} disabled={isLoading || !captchaToken} style={{ background: 'none', border: 'none', color: (isLoading || !captchaToken) ? 'var(--text-muted)' : 'var(--brand-primary)', fontWeight: 'bold', fontSize: '13px', cursor: (isLoading || !captchaToken) ? 'not-allowed' : 'pointer' }}>
                      Resend Code
                    </button>
                  </>
                )}

                <button type="button" onClick={() => { setIsOtpSent(false); setOtpToken(''); setCountdown(0); setErrorMsg(''); resetCaptcha(); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '12.5px', textDecoration: 'underline', fontWeight: '500' }}>
                  Wait, I need to use a different email
                </button>
              </div>
            </form>
          )}

          <div style={{ textAlign: 'center', marginTop: '16px', fontSize: '13px', color: 'var(--text-muted)' }}>
            Already have an account? <span onClick={() => navigate('/login', { replace: true })} style={{ color: 'var(--brand-primary)', fontWeight: 'bold', cursor: 'pointer' }}>Log in</span>
          </div>

        </div>
      </div>
    </>
  );
}