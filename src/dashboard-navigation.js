import { useLocation, useNavigate } from 'react-router-dom'

export function dashboardView({ hash, search }) {
  const section = hash.slice(1)
  const filters = new URLSearchParams(search)
  if (section === 'founder-detail' || section === 'source-evidence') {
    return filters.get('founder') ? 'founder-detail' : 'discover'
  }
  if (section === 'draft-editor') return filters.get('draft') ? 'draft-editor' : 'drafts'
  return ['discover', 'saved', 'drafts', 'outreach', 'profile', 'settings', 'research'].includes(section) ? section : ''
}

export function dashboardSection(section, filters = {}) {
  const search = new URLSearchParams()
  for (const [key, value] of new URLSearchParams(filters)) {
    search.append(`${section}.${key}`, value)
  }
  return { pathname: '/dashboard', search: search.toString(), hash: section ? `#${section}` : '' }
}

export function dashboardDetail(kind, id, search, from) {
  const filters = new URLSearchParams(search)
  if (id) filters.set(kind, id)
  else filters.delete(kind)
  const listing = kind === 'founder' && filters.get('founderFrom') === 'saved' ? 'saved' : 'discover'
  if (kind === 'founder') {
    if (id && from === 'saved') filters.set('founderFrom', 'saved')
    else filters.delete('founderFrom')
  }
  const target = kind === 'founder' ? (id ? 'founder-detail' : listing) : (id ? 'draft-editor' : 'drafts')
  return { pathname: '/dashboard', search: filters.toString(), hash: `#${target}` }
}

function readFilters(search, prefix) {
  const filters = new URLSearchParams()
  for (const [key, value] of search) {
    if (key.startsWith(prefix)) filters.append(key.slice(prefix.length), value)
  }
  return filters
}

export function useDashboardFilters(section) {
  const location = useLocation()
  const navigate = useNavigate()
  const prefix = `${section}.`
  const filters = readFilters(new URLSearchParams(location.search), prefix)

  function setFilters(next) {
    const allFilters = new URLSearchParams(window.location.search)
    const updated = typeof next === 'function' ? next(readFilters(allFilters, prefix)) : next
    const destination = dashboardSection(section, updated)
    const search = new URLSearchParams(destination.search)
    for (const [key, value] of allFilters) {
      if (!key.startsWith(prefix)) search.append(key, value)
    }
    navigate({ ...destination, search: search.toString() })
  }

  return [filters, setFilters]
}
