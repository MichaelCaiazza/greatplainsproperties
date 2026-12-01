// Shown only when Cloudflare Access hasn't let a request through to the app: an expired sign-in (reload to sign in
// again) or an email that isn't on ALLOWED_EMAILS (sign out to switch to another). Access itself does the signing in.
import React from 'react'
import { useSync } from '../../state/store.jsx'

export default function SignIn() {
  const sync = useSync()
  const denied = !!sync.email
  return (
    <div className="signin">
      <div className="signin-card">
        <img className="signin-logo on-light" src="/brand/logo-green.png" alt="Great Plains Properties LLC" />
        <img className="signin-logo on-dark" src="/brand/logo-cream.png" alt="Great Plains Properties LLC" />
        <p className="dim">{denied ? sync.error : 'Your sign-in has expired.'}</p>
        <div className="signin-btns">
          {denied
            ? <a className="btn primary big" href="/cdn-cgi/access/logout">Sign in with another email</a>
            : <button type="button" className="btn primary big" onClick={() => location.reload()}>Sign in</button>}
        </div>
      </div>
    </div>
  )
}
