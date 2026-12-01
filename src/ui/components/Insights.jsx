// The dashboard band on Leads and Pipeline: a row of chart cards that can be folded away (remembered per page).
import React, { useState } from 'react'

const key = (id) => `gpp.insights.${id}`
const read = (id) => { try { return localStorage.getItem(key(id)) !== 'closed' } catch { return true } }

export default function Insights({ id, children }) {
  const [open, setOpen] = useState(() => read(id))
  const flip = () => { setOpen(!open); try { localStorage.setItem(key(id), open ? 'closed' : 'open') } catch {} }
  return (
    <section className="group insights">
      <button type="button" className="disclose" aria-expanded={open} onClick={flip}><span className={`tri ${open ? 'open' : ''}`} />Insights</button>
      {open && <div className="dash">{children}</div>}
    </section>
  )
}
