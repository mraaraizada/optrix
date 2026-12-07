import { useLocation, useOutletContext } from 'react-router-dom'
import { DashboardOverview, Discover, FounderDetail } from './directory'
import { DraftEditor, DraftLibrary, Outreach, Settings } from './outreach'
import { Profile } from './profile'
import { ResearchReport } from './research'
import { dashboardView } from './dashboard-navigation'

const pages = {
  discover: { label: 'Discover', Component: Discover },
  saved: { label: 'Saved founders', Component: Discover },
  drafts: { label: 'Email drafts', Component: DraftLibrary },
  outreach: { label: 'Outreach', Component: Outreach },
  profile: { label: 'My profile', Component: Profile },
  settings: { label: 'Settings', Component: Settings },
  research: { label: 'Directory research', Component: ResearchReport },
  'founder-detail': { label: 'Founder profile', Component: FounderDetail, param: 'founder' },
  'draft-editor': { label: 'Draft editor', Component: DraftEditor, param: 'draft' },
}

export function Dashboard() {
  const location = useLocation()
  const { toolbar } = useOutletContext()
  const view = dashboardView(location)
  if (!view) return <DashboardOverview />

  const { label, Component, param } = pages[view]
  const id = param ? new URLSearchParams(location.search).get(param) : undefined
  return <>
    {toolbar}
    <section key={view} id={view} className="dashboard-section" aria-label={label} tabIndex={-1}>
      <Component key={id} id={id} saved={view === 'saved'} />
    </section>
  </>
}
