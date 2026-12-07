import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, applySession, refreshSession, useAction, useResource, watchSession } from './api'
import { BrandMark, Icon } from './icons'
import { Avatar, Badge, ButtonLink, Feedback, Resource } from './ui'
import { Dashboard } from './dashboard'
import { LandingPage } from './landing'
import { dashboardDetail, dashboardSection, dashboardView, useDashboardFilters } from './dashboard-navigation'

const nav = [
  ['Overview', 'grid', ''],
  ['Discover founders', 'search', 'discover'],
  ['Saved founders', 'bookmark', 'saved'],
  ['Email drafts', 'content', 'drafts'],
  ['Outreach', 'mail', 'outreach'],
  ['My profile', 'user', 'profile'],
  ['Settings', 'settings', 'settings'],
]

function Brand({ to = '/' }) {
  return <Link className="brand" to={to} aria-label="optrix. home"><span className="brand-mark"><BrandMark /></span><span>optrix.</span></Link>
}

function Sidebar({ user, open, setOpen, closeButton }) {
  const location = useLocation()
  const view = dashboardView(location)
  const filters = new URLSearchParams(location.search)
  const active = view === 'founder-detail' ? (filters.get('founderFrom') === 'saved' ? 'saved' : 'discover') :
    view === 'draft-editor' ? 'drafts' : view
  for (const key of ['founder', 'founderFrom', 'draft']) filters.delete(key)
  const search = filters.toString()
  return <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label="Sidebar">
    <div className="sidebar-heading"><Brand to="/dashboard" /><button ref={closeButton} className="icon-button close-navigation" aria-label="Close navigation" type="button" onClick={() => setOpen(false)}><Icon name="close" /></button></div>
    <nav className="navigation" aria-label="Workspace">
      {nav.map(([label, icon, section]) => <Link key={section} to={{ ...dashboardSection(section), search }} onClick={() => setOpen(false)}
        aria-current={active === section ? 'page' : undefined} className="nav-item">
        <Icon name={icon} size={19} /><span>{label}</span>
      </Link>)}
    </nav>
    <Link className="text-link directory-research-link" to={{ ...dashboardSection('research'), search }} onClick={() => setOpen(false)}
      aria-current={active === 'research' ? 'page' : undefined}>Directory research</Link>
    <Link className="workspace" to={{ ...dashboardSection('settings'), search }} onClick={() => setOpen(false)}><Avatar name={user.email} /><span><strong>Candidate workspace</strong><small>{user.email}</small></span></Link>
  </aside>
}

function Toolbar({ user, menuOpen, setMenuOpen, menuButton }) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const [, setDiscoverFilters] = useDashboardFilters('discover')
  const action = useAction()
  const settings = useRef(null)
  useEffect(() => {
    const dismiss = (event) => {
      const menu = settings.current
      if (!menu?.open) return
      if (event.type === 'pointerdown' && !menu.contains(event.target)) menu.open = false
      if (event.type === 'keydown' && event.key === 'Escape') {
        menu.open = false
        menu.querySelector('summary').focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
    }
  }, [])

  return <div className="topbar overview-toolbar">
    <div className="toolbar-left">
      <button ref={menuButton} type="button" className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button>
      <form role="search" className="search-frame" onSubmit={(event) => {
        event.preventDefault()
        const q = new FormData(event.currentTarget).get('q')?.trim()
        setDiscoverFilters(q ? { q } : {})
      }}>
        <Icon name="search" size={19} />
        <input name="q" type="search" placeholder="Search founders or startups" aria-label="Search founders or startups" />
      </form>
    </div>
    <div className="toolbar-actions">
      <details ref={settings} className="account-menu">
        <summary aria-label="Account menu"><Avatar name={user.email} /><Icon name="chevron" size={15} /></summary>
        <div className="account-panel">
          <strong>{user.email}</strong>
          <Link className="button quiet" to={{ ...dashboardSection('settings'), search }} onClick={() => { settings.current.open = false }}>Account settings</Link>
          <button className="button quiet" disabled={action.waiting} onClick={() => action.run(async () => {
            await api('/auth/logout', { method: 'POST', auth: false })
            applySession(null)
            navigate('/')
          })}>{action.waiting ? 'Signing out…' : 'Sign out'}</button>
          <Feedback action={action} />
        </div>
      </details>
    </div>
  </div>
}

function Workspace({ user }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const { hash, key } = location
  const view = dashboardView(location)
  const content = useRef(null)
  const openButton = useRef(null)
  const closeButton = useRef(null)
  const opened = useRef(false)
  const toolbar = <Toolbar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} menuButton={openButton} />
  useEffect(() => {
    if (!menuOpen) {
      if (opened.current && openButton.current?.getClientRects().length) openButton.current.focus({ preventScroll: true })
      opened.current = false
      return
    }
    opened.current = true
    closeButton.current.focus()
    const escape = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
    const mobile = window.matchMedia('(max-width: 690px)')
    const resize = () => { if (!mobile.matches) setMenuOpen(false) }
    document.addEventListener('keydown', escape)
    mobile.addEventListener('change', resize)
    return () => {
      document.removeEventListener('keydown', escape)
      mobile.removeEventListener('change', resize)
    }
  }, [menuOpen])
  useEffect(() => {
    const section = view && document.getElementById(view)
    if (hash === '#source-evidence' && view === 'founder-detail') {
      // The evidence panel appears after the founder resource finishes loading.
      return
    }
    const target = section || content.current
    target.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [hash, key, view])

  return <>
    <a className="skip-link" href="#content" onClick={(event) => {
      event.preventDefault()
      content.current.focus()
    }}>Skip to content</a>
    <Sidebar user={user} open={menuOpen} setOpen={setMenuOpen} closeButton={closeButton} />
    {menuOpen && <button type="button" className="nav-backdrop" aria-label="Close navigation overlay" tabIndex={-1} onClick={() => setMenuOpen(false)} />}
    <div className="workspace-shell" inert={menuOpen || undefined}>
      <main className="dashboard" id="content" ref={content} tabIndex={-1}><Outlet context={{ toolbar, user }} /></main>
    </div>
  </>
}

function PublicFrame({ user, children, marketing = false }) {
  return <div className="public-frame">
    <header className="public-bar"><div className="public-container public-bar-inner"><Brand />
      <nav className="public-nav" aria-label="Public navigation">
        {marketing && <a className="how-link" href="#how-it-works">How it works</a>}
        <Link className="sample-link" to="/sample">Sample directory</Link>
      </nav>
      <details className="public-mobile-nav">
        <summary className="icon-button" aria-label="Open site navigation"><Icon name="menu" size={18} /></summary>
        <nav aria-label="Mobile public navigation">
          <a href={marketing ? '#how-it-works' : '/#how-it-works'} onClick={(event) => { event.currentTarget.closest('details').open = false }}>How it works</a>
          <Link to="/sample" onClick={(event) => { event.currentTarget.closest('details').open = false }}>Sample directory</Link>
        </nav>
      </details>
      <div className="public-actions">
        {!user && <Link to="/login">Sign in</Link>}
        {(marketing || user) && <ButtonLink primary to={user ? '/dashboard' : '/register'}>{user ? 'Workspace' : 'Get started'}</ButtonLink>}
      </div>
    </div></header>
    <main className={marketing ? 'public-marketing' : 'public-content'} id="content">{children}</main>
  </div>
}

function Landing({ user }) {
  return <PublicFrame user={user} marketing><LandingPage user={user} /></PublicFrame>
}

function Sample({ user }) {
  const sample = useResource('/sample', true)
  return <PublicFrame user={user}><div className="public-page">
    <div className="page-heading"><div><h1>Sample directory</h1><p>Explore published sources for a selection of Indian startups.</p></div></div>
    <Resource resource={sample}>{(companies) => companies.length ? <div className="public-cards">
      {companies.map((company) => <article className="card sample-company" key={company.id}>
        <div className="sample-company-head"><Avatar name={company.name} /><div><h2>{company.name}</h2><small>{company.location || 'City unconfirmed'}</small></div><Badge>{company.sector}</Badge></div>
        <p>{company.description}</p>
        <ul className="plain-list">{company.founders.map(({ name, role }) => <li key={name}><strong>{name}</strong><span>{role}</span></li>)}</ul>
        <div className="source-links">{company.sources.map((source) => <a className="text-link" key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.factKey === 'india' ? 'India connection' : 'Product source'} <Icon name="external" size={14} /></a>)}</div>
      </article>)}
    </div> : <div className="card empty-state"><h2>No sample founders are available</h2><p>Check back later to explore the directory.</p><ButtonLink to="/">Back to home</ButtonLink></div>}</Resource>
  </div></PublicFrame>
}

const authCopy = {
  login: ['Sign in', 'Pick up where you left off.'],
  register: ['Create your account', 'We’ll send a six-digit verification code to your email.'],
  forgot: ['Reset your password', 'Request a one-time link for your account.'],
  verify: ['Verify your email', 'Enter the six-digit code from your inbox and your signup password.'],
  reset: ['Set a new password', 'Your existing sessions close after the reset.'],
  resend: ['Resend verification', 'Request a fresh six-digit verification code.'],
}

function AuthScreen({ kind, user }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const action = useAction()
  const config = useResource('/config', true)
  const token = useRef(new URLSearchParams(window.location.hash.slice(1)).get('token'))
  const [complete, setComplete] = useState(false)
  const [title, description] = authCopy[kind]
  const linkMode = kind === 'reset' || (kind === 'verify' && Boolean(token.current))
  const codeMode = kind === 'verify' && !linkMode
  const setsPassword = linkMode || kind === 'register'
  const willSend = ['register', 'forgot', 'resend'].includes(kind)
  const inbox = config.data?.accountEmailInboxUrl
  const inboxLink = inbox && <a className="text-link" href={inbox} target="_blank" rel="noreferrer">Open the Mailpit inbox <Icon name="external" size={14} /></a>
  const accountDescription = inbox && kind === 'register' ? 'This local preview puts signup codes in Mailpit.' :
    inbox && codeMode ? 'Enter the six-digit code from Mailpit and your signup password.' : description

  useEffect(() => {
    if (linkMode && window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [linkMode])

  async function submit(event) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    const path = kind === 'resend' ? 'resend-verification' : kind
    await action.run(async () => {
      const result = await api(`/auth/${path}`, { method: 'POST', auth: false, body: linkMode ? { ...form, token: token.current } : form })
      if (result.accessToken) {
        applySession(result)
        navigate(dashboardSection(result.user.hasProfile ? '' : 'profile'), { replace: true })
      } else if (kind === 'register' || kind === 'resend') {
        navigate('/verify', { replace: true, state: { email: form.email, codeRequested: true } })
      } else {
        setComplete(true)
      }
    })
  }

  return <PublicFrame user={user}><section className="auth-card">
    <span className="auth-mark"><BrandMark /></span>
    <div><h1>{title}</h1><p>{kind === 'verify' && linkMode ? 'Set a password to finish creating your account.' : accountDescription}</p></div>
    {complete ? <div className="stack">
      <p role="status" className="notice success">{willSend ? `If this address is eligible, check ${inbox ? 'Mailpit' : 'your inbox'} for the one-time link.` :
        kind === 'verify' ? 'Your email is verified. Sign in with the password you set.' : 'Your password has been reset.'}</p>
      {willSend && inboxLink}
      <ButtonLink to="/login" primary>Go to sign in</ButtonLink>
    </div> : <>
      {willSend && config.waiting && <p role="status" className="muted">Checking account email availability…</p>}
      {willSend && config.error && <div className="notice notice-row"><span>{config.error.message}</span>
        <button type="button" className="button" onClick={config.reload}>Retry</button></div>}
      {willSend && config.data?.accountEmailEnabled === false && <p className="notice">{config.data.accountEmailIssue}</p>}
      {codeMode && state?.codeRequested && <p role="status" className="notice">If this address is eligible, check {inbox ? 'Mailpit' : 'your inbox'} for a code. It expires after 10 minutes.</p>}
      {(willSend || codeMode) && inboxLink}
      {linkMode && !token.current ? <p role="alert" className="notice danger">Open the full one-time link from your email.</p> :
        <form className="stack" onSubmit={submit}>
          {kind === 'register' && <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>}
          {!linkMode && <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} defaultValue={state?.email || ''} required /></label>}
          {codeMode && <label>Verification code<input name="code" type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>}
          {(setsPassword || codeMode || kind === 'login') && <label>Password<input name="password" type="password" autoComplete={setsPassword ? 'new-password' : 'current-password'}
            minLength={setsPassword ? 12 : 1} maxLength={72} required />{setsPassword && <small>Use at least 12 characters. Some characters count toward the 72-byte limit more quickly.</small>}</label>}
          <button className="button primary" type="submit" disabled={action.waiting || (willSend && !config.data?.accountEmailEnabled)}>{action.waiting ? 'Working…' : title}</button>
          <Feedback action={action} />
        </form>}
      <nav className="auth-links" aria-label="Account help">
        {kind === 'login' ? <><Link to="/register">Create an account</Link><Link to="/forgot">Forgot password?</Link><Link to="/verify">Verify your email</Link></> :
          <>{codeMode && <Link to="/resend" state={{ email: state?.email }}>Request a fresh code</Link>}<Link to="/login">Back to sign in</Link></>}
      </nav>
    </>}
  </section></PublicFrame>
}

function Protected({ user, waiting, error, retry }) {
  if (waiting || error) return <PublicFrame user={user}><Resource resource={{ waiting, error, reload: retry }} /></PublicFrame>
  return user ? <Workspace user={user} /> : <Navigate to="/login" replace />
}

function DashboardRedirect({ section, detail }) {
  const { id } = useParams()
  const { search } = useLocation()
  return <Navigate to={detail ? dashboardDetail(detail, id) : dashboardSection(section, search)} replace />
}

export default function App() {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState({ waiting: true, error: null })

  function retry() {
    setSession({ waiting: true, error: null })
    refreshSession().then(
      () => setSession({ waiting: false, error: null }),
      (error) => setSession({ waiting: false, error }),
    )
  }

  useEffect(() => {
    const unsubscribe = watchSession(setUser)
    refreshSession().then(
      () => setSession({ waiting: false, error: null }),
      (error) => setSession({ waiting: false, error }),
    )
    return unsubscribe
  }, [])

  return <Routes>
    <Route path="/" element={<Landing user={user} />} />
    <Route path="/sample" element={<Sample user={user} />} />
    {Object.keys(authCopy).map((kind) => <Route key={kind} path={`/${kind}`} element={<AuthScreen key={kind} kind={kind} user={user} />} />)}
    <Route path="/forgot-password" element={<AuthScreen key="forgot-password" kind="forgot" user={user} />} />
    <Route path="/reset-password" element={<AuthScreen key="reset-password" kind="reset" user={user} />} />
    <Route element={<Protected user={user} {...session} retry={retry} />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/discover" element={<DashboardRedirect section="discover" />} />
      <Route path="/founders/:id" element={<DashboardRedirect detail="founder" />} />
      <Route path="/saved" element={<DashboardRedirect section="saved" />} />
      <Route path="/onboarding" element={<DashboardRedirect section="profile" />} />
      <Route path="/profile" element={<DashboardRedirect section="profile" />} />
      <Route path="/outreach" element={<DashboardRedirect section="outreach" />} />
      <Route path="/drafts" element={<DashboardRedirect section="drafts" />} />
      <Route path="/drafts/:id" element={<DashboardRedirect detail="draft" />} />
      <Route path="/research" element={<DashboardRedirect section="research" />} />
      <Route path="/outreach/:id" element={<DashboardRedirect detail="draft" />} />
      <Route path="/settings" element={<DashboardRedirect section="settings" />} />
    </Route>
    <Route path="*" element={<PublicFrame user={user}><div className="card empty-state"><h1>Page not found</h1><ButtonLink to="/">Return home</ButtonLink></div></PublicFrame>} />
  </Routes>
}
