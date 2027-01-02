import { House, Menu, Route, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import logo from '../../assets/logo.png'
import useAuth from '../../hooks/useAuth.js'
import useSlidingIndicator from '../../hooks/useSlidingIndicator.js'

const links = [
  { href: '#home', label: 'Home', icon: House },
  { href: '#features', label: 'Features', icon: Sparkles },
  { href: '#how', label: 'How it works', icon: Route },
]

function LandingNavbar() {
  const [open, setOpen] = useState(false)
  const { isAuthenticated } = useAuth()
  const { hash: routeHash } = useLocation()
  const [hash, setHash] = useState(() => window.location.hash)
  const [listRef, indicatorRef] = useSlidingIndicator()
  const current = links.some((l) => l.href === hash) ? hash : '#home'

  useEffect(() => {
    const sync = () => setHash(window.location.hash)
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [routeHash])

  return (
    <nav className="lnav" aria-label="Main">
      <Link to="/" className="brand">
        <img src={logo} alt="NO_ARREAR logo" className="brand__logo" />
        <span className="brand__name">NO_ARREAR</span>
      </Link>

      <ul className={`lnav__links ${open ? 'is-open' : ''}`} ref={listRef}>
        <li className="slide-indicator" ref={indicatorRef} aria-hidden="true" />
        {links.map((l) => (
          <li key={l.href}>
            <a
              href={l.href}
              className={current === l.href ? 'is-active' : undefined}
              aria-current={current === l.href ? 'location' : undefined}
              onClick={() => { setHash(l.href); setOpen(false) }}
            >
              <l.icon size={16} aria-hidden="true" />
              <span>{l.label}</span>
            </a>
          </li>
        ))}
        <li className="lnav__mobile-cta">
          <Link to={isAuthenticated ? '/dashboard' : '/login'} className="pill pill--outline">
            {isAuthenticated ? 'Dashboard' : 'Login'}
          </Link>
        </li>
      </ul>

      <Link to={isAuthenticated ? '/dashboard' : '/login'} className="pill pill--outline lnav__cta">
        {isAuthenticated ? 'Dashboard' : 'Login'}
      </Link>
      <button type="button" className="icon-btn lnav__toggle" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={open}>
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
    </nav>
  )
}

export default LandingNavbar
