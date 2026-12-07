import { Link, useLocation } from 'react-router-dom'
import { dashboardDetail } from './dashboard-navigation'
import { Icon } from './icons'

export const formatDate = (value) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
export const dayOnly = (value) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : '—'
export const readable = (value) => String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

export const eventLabels = {
  DRAFT_CREATED: 'Draft created', DRAFT_EDITED: 'Draft edited', DRAFT_REFINED: 'Draft refined',
  DRAFT_APPROVED: 'Revision approved', TEST_ATTEMPTED: 'Self-test started',
  TEST_CAPTURED: 'Captured locally', TEST_ACCEPTED: 'Accepted by email provider', TEST_DELIVERED: 'Delivery confirmed',
  TEST_FAILED: 'Self-test rejected', TEST_UNKNOWN: 'Self-test outcome unknown',
  TEST_RECEIPT_CONFIRMED: 'Test receipt confirmed', NOTE: 'Manual note',
  REPLY_REPORTED: 'Reply reported manually', INTERVIEW_REPORTED: 'Interview reported manually',
}

export const statuses = {
  PENDING: ['In progress', 'lilac'],
  CAPTURED: ['Captured locally', 'mint'],
  ACCEPTED: ['Provider accepted', 'lilac'],
  DELIVERED: ['Delivery confirmed', 'mint'],
  FAILED: ['Failed', 'coral'],
  UNKNOWN: ['Outcome unknown', 'yellow'],
  draft: ['Draft', 'neutral'],
  reviewed: ['Reviewed', 'lilac'],
  archived: ['Archived', 'neutral'],
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`status status-${tone}`}>{children}</span>
}

export function Status({ value }) {
  const [label, tone] = statuses[value] || [readable(value), 'neutral']
  return <Badge tone={tone}>{label}</Badge>
}

export function Avatar({ name, size = '' }) {
  const initials = String(name || 'Candidate').split(/[@\s.-]+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join('')
  const color = [...initials].reduce((total, value) => total + value.charCodeAt(0), 0) % 4
  return <span className={`monogram avatar-${color} ${size}`} aria-hidden="true">{initials}</span>
}

export function ButtonLink({ to, children, primary = false, icon }) {
  return <Link className={`button${primary ? ' primary' : ''}`} to={to}>{children}{icon && <Icon name={icon} size={16} />}</Link>
}

export function PageHeading({ title, description, children, heading: Heading = 'h1' }) {
  return <header className="page-heading"><div><Heading>{title}</Heading>{description && <p>{description}</p>}</div>{children}</header>
}

export function Resource({ resource, children }) {
  if (resource.waiting) return <div className="card loading" role="status">
    <span><span className="spinner" aria-hidden="true" />Loading your workspace…</span>
    <div className="skeleton-lines" aria-hidden="true"><span /><span /><span /></div>
  </div>
  if (resource.error) return <div className="card empty-state" role="alert"><h2>Couldn’t load this view</h2><p>{resource.error.message}</p>
    <button className="button" onClick={resource.reload}>Try again</button></div>
  return children(resource.data)
}

export function Feedback({ action }) {
  if (action.error) return <p role="alert" className="notice danger">{action.error.message}</p>
  if (action.message) return <p role="status" className="notice success">{action.message}</p>
  return null
}

export function Empty({ title, description, children }) {
  return <div className="card empty-state"><h3>{title}</h3><p>{description}</p>{children}</div>
}

export function Pager({ page, pageCount, onChange }) {
  if (pageCount < 2 && page === 1) return null
  return <nav className="pagination" aria-label="Pagination">
    <button className="button" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
    <span>Page {page} of {Math.max(1, pageCount)}</span>
    <button className="button" type="button" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>Next</button>
  </nav>
}

export function Events({ items, compact = false }) {
  const { search } = useLocation()
  if (!items.length) return <p className="table-empty">Your draft and email activity will appear here.</p>
  return <ul className="record-list event-list" aria-label="Outreach events">
    {items.map((item) => <li key={item.id} className="record-row">
      <Link className="person" to={dashboardDetail('founder', item.founder.id, search)}><Avatar name={item.founder.name} /><span><strong>{item.founder.name}</strong><small>{item.founder.company.name}</small></span></Link>
      <div className="event-content">
        {item.draftId ? <Link className="text-link" to={dashboardDetail('draft', item.draftId, search)}>{eventLabels[item.type] || readable(item.type)}</Link> : <strong>{eventLabels[item.type] || readable(item.type)}</strong>}
        {!compact && item.notes && <p>{item.notes}</p>}
      </div>
      <time className="table-date" dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
    </li>)}
  </ul>
}
