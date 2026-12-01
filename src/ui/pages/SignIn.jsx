// The way in: the full Great Plains Properties logo and one or two sign-in buttons.
import React, { useEffect, useState } from 'react'

export default function SignIn() {
  const [cfg, setCfg] = useState(null)
  const error = new URLSearchParams(location.search).get('signin_error')
  useEffect(() => { fetch('/auth/config').then((r) => r.json()).then(setCfg).catch(() => setCfg({})) }, [])
  return (
    <div className="signin">
      <div className="signin-card">
        <img className="signin-logo on-light" src="/brand/logo-green.png" alt="Great Plains Properties LLC" />
        <img className="signin-logo on-dark" src="/brand/logo-cream.png" alt="Great Plains Properties LLC" />
        {error && <p className="note bad">{error}</p>}
        <div className="signin-btns">
          {cfg?.google && <a className="btn primary big" href="/auth/google/start">Sign in with Google</a>}
          {cfg?.microsoft && <a className="btn big" href="/auth/microsoft/start">Sign in with Microsoft</a>}
          {cfg && !cfg.google && !cfg.microsoft && <p className="dim">Sign-in isn’t set up on this site yet. SETUP.md › 3.</p>}
        </div>
      </div>
    </div>
  )
}
