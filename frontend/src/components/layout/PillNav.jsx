import { Bookmark, BookOpen, CalendarDays, FolderOpen, Layers, LayoutDashboard, Sparkles, User } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import useAuth from '../../hooks/useAuth.js'
import useSlidingIndicator from '../../hooks/useSlidingIndicator.js'
import { isAdmin } from '../../utils/roles.js'

const links = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/academics', label: 'Academics', icon: BookOpen },
  { to: '/materials', label: 'Study Materials', icon: FolderOpen },
  { to: '/generate-questions', label: 'Generate Questions', icon: Sparkles },
  { to: '/saved-questions', label: 'Saved Questions', icon: Bookmark },
  { to: '/study-planner', label: 'Study Planner', icon: CalendarDays, studentOnly: true },
  { to: '/components', label: 'Components', icon: Layers, adminOnly: true },
]

function PillNav() {
  const { user } = useAuth()
  useLocation() // re-render on route change so the highlight follows
  const [listRef, indicatorRef] = useSlidingIndicator()
  const visibleLinks = links.filter((link) => (!link.adminOnly || isAdmin(user)) && (!link.studentOnly || !isAdmin(user)))

  return (
    <nav className="pillnav" aria-label="Primary">
      <div className="pillnav__bar">
        <div className="pillnav__list" ref={listRef}>
          <span className="slide-indicator" ref={indicatorRef} aria-hidden="true" />
          {visibleLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `pillnav__link ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  )
}

export default PillNav
