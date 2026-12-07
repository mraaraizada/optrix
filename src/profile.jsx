import { useEffect, useRef, useState } from 'react'
import { useLocation, useOutletContext } from 'react-router-dom'
import { api, useAction, useResource } from './api'
import { dashboardSection } from './dashboard-navigation'
import { Icon } from './icons'
import { parsePdf } from './pdf'
import { Badge, ButtonLink, dayOnly, Feedback, PageHeading, Resource } from './ui'

const preferenceFields = {
  roles: ['Target roles', 'Frontend, product design'],
  sectors: ['Sectors', 'Developer tools, Fintech'],
  interests: ['Interests', 'Testing, geospatial data'],
  locations: ['Location preferences', 'Bengaluru, Mumbai'],
}
const kinds = { skill: 'Skill', project: 'Project', education: 'Education', employment: 'Employment', certification: 'Certification' }
const modeOptions = ['Remote', 'Hybrid', 'On-site', 'Flexible']
const split = (value) => [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))]
const withLocalKey = (item) => ({ ...item, localKey: item.id || crypto.randomUUID() })

function FactEditor({ fact, onChange, onRemove, number }) {
  function control(field, label, settings = {}) {
    return <label>{label}<input {...settings} value={fact[field] || ''} onChange={(event) => onChange({ [field]: event.target.value })} /></label>
  }

  return <fieldset className="fact-editor">
    <legend>{kinds[fact.kind]} {number}</legend>
    <div className="fact-fields">
      <label>Kind<select value={fact.kind} onChange={(event) => onChange({ kind: event.target.value })}>
        {Object.entries(kinds).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}</select></label>
      {control('title', ({ skill: 'Skill name', project: 'Project name', education: 'Degree or course', employment: 'Role', certification: 'Credential name' })[fact.kind], { maxLength: 100, required: true })}
      {['education', 'employment'].includes(fact.kind) && <>
        {control('organization', fact.kind === 'education' ? 'Institution' : 'Company', { maxLength: 100 })}
        {control('start', 'Start date', { placeholder: 'YYYY or YYYY-MM', maxLength: 7 })}
        {control('end', 'End date', { placeholder: 'YYYY or YYYY-MM', maxLength: 7 })}
      </>}
      {fact.kind !== 'skill' && control('detail', 'Description', { maxLength: 360 })}
      {fact.kind === 'project' && <>
        {control('contribution', 'Your contribution', { maxLength: 300 })}
        {control('url', 'Project link', { type: 'url', maxLength: 500, placeholder: 'https://' })}
      </>}
      {fact.kind === 'certification' && <>
        {control('organization', 'Issuing organisation', { maxLength: 100 })}
        {control('start', 'Issued date', { placeholder: 'YYYY or YYYY-MM', maxLength: 7 })}
        {control('url', 'Credential link', { type: 'url', maxLength: 500, placeholder: 'https://' })}
      </>}
    </div>
    <button className="button quiet danger-text" type="button" onClick={onRemove}>Remove fact</button>
  </fieldset>
}

function ProfileForm({ initial, accountName }) {
  const { search } = useLocation()
  const [profile, setProfile] = useState(initial)
  const [name, setName] = useState(initial?.displayName || accountName || '')
  const [facts, setFacts] = useState((initial?.facts || []).map(withLocalKey))
  const [preferences, setPreferences] = useState(() => Object.fromEntries(Object.keys(preferenceFields).map((key) => [key, (initial?.preferences?.[key] || []).join(', ')])))
  const [objective, setObjective] = useState(initial?.preferences?.careerObjective || '')
  const [workModes, setWorkModes] = useState(initial?.preferences?.workModes || [])
  const [suggestions, setSuggestions] = useState(null)
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [provider, setProvider] = useState(null)
  const [uploadName, setUploadName] = useState('')
  const [step, setStep] = useState(initial ? 1 : 0)
  const previousStep = useRef(step)
  const workflow = useRef(null)
  const config = useResource('/config', true)
  const upload = useAction()
  const extraction = useAction()
  const save = useAction()

  useEffect(() => {
    if (step === previousStep.current) return
    previousStep.current = step
    workflow.current.querySelector('h2')?.focus()
  }, [step])

  function modify(localKey, update) {
    setFacts((items) => items.map((item) => item.localKey === localKey ? { ...item, ...update } : item))
  }

  function factPayload({ localKey: _localKey, ...item }) {
    const fields = ({ skill: ['id', 'kind', 'title'], project: ['id', 'kind', 'title', 'detail', 'contribution', 'url'], education: ['id', 'kind', 'title', 'organization', 'start', 'end', 'detail'],
      employment: ['id', 'kind', 'title', 'organization', 'start', 'end', 'detail'], certification: ['id', 'kind', 'title', 'organization', 'start', 'detail', 'url'] })[item.kind]
    return Object.fromEntries(fields.flatMap((key) => item[key]?.trim() ? [[key, item[key].trim()]] : []))
  }

  function applySuggestions() {
    if (suggestions.displayName) setName(suggestions.displayName)
    if (suggestions.careerObjective) setObjective(suggestions.careerObjective)
    if (suggestions.workModes?.length) setWorkModes((current) => [...new Set([...current, ...suggestions.workModes])])
    setPreferences((current) => Object.fromEntries(Object.entries(current).map(([key, value]) =>
      [key, [...new Set([...split(value), ...(suggestions[key] || [])])].slice(0, 12).join(', ')])))
    setSuggestions(null)
    setStep(1)
  }

  function confirmProfile(event) {
    event.preventDefault()
    save.run(async () => {
      if (!facts.length && !split(preferences.roles).length) throw new Error('Add a skill, experience, or a target role to continue.')
      const next = await api('/profile', { method: 'PATCH', body: {
        displayName: name, expectedVersion: profile?.version || 0, facts: facts.map(factPayload),
        preferences: { ...Object.fromEntries(Object.entries(preferences).map(([key, value]) => [key, split(value)])),
          workModes, ...(objective.trim() ? { careerObjective: objective } : {}) },
      } })
      setProfile(next)
      setFacts(next.facts.map(withLocalKey))
    }, 'Profile confirmed. Your matches now use these details.')
  }

  return <>
    <PageHeading title={profile ? 'My profile' : 'Build your profile'} description="Tell us about your background so we can find relevant founders.">
      {profile && <ButtonLink to={{ ...dashboardSection('discover'), search }} primary>Discover founders</ButtonLink>}
    </PageHeading>
    <div ref={workflow} className="profile-workflow">
      <ol className="profile-steps" aria-label="Profile setup progress">{['Add your background', 'Review your details', 'Set preferences'].map((label, index) =>
        <li key={label} aria-current={step === index ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
      {step === 1 && <section className="card section-card">
        <header className="section-head"><div><h2 tabIndex={-1}>Review your details</h2><p>Keep the details you’re comfortable using in your introductions.</p></div>
          {profile && <Badge tone="mint">Confirmed {dayOnly(profile.confirmedAt)}</Badge>}</header>
        <form className="section-body stack" onSubmit={(event) => { event.preventDefault(); setStep(2) }}>
          <label>Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="name" required /></label>
          <div className="section-subhead"><h3>Skills and experience</h3><button className="button" type="button" disabled={facts.length >= 60}
            onClick={() => setFacts((items) => [...items, withLocalKey({ kind: 'skill', title: '' })])}><Icon name="plus" size={16} />Add detail</button></div>
          {facts.length ? facts.map((fact, index) => <FactEditor fact={fact} key={fact.localKey} number={index + 1}
            onChange={(update) => modify(fact.localKey, update)} onRemove={() => setFacts((items) => items.filter((item) => item.localKey !== fact.localKey))} />)
            : <p className="subtle-panel">Add skills, education, work, or projects you can talk about in an interview.</p>}
          <div className="actions"><button className="button primary" type="submit">Continue to preferences</button>
            <button className="button quiet" type="button" onClick={() => setStep(0)}>Back to résumé options</button></div>
        </form>
      </section>}
      {step === 2 && <section className="card section-card">
        <header className="section-head"><div><h2 tabIndex={-1}>Set preferences</h2><p>Tell us what kind of opportunity you’re looking for.</p></div></header>
        <form className="section-body stack" onSubmit={confirmProfile}>
          <div className="form-grid">
            {Object.entries(preferenceFields).map(([key, [label, placeholder]]) => <label key={key}>{label}
              <input value={preferences[key]} maxLength={500} placeholder={placeholder} onChange={(event) => setPreferences((prior) => ({ ...prior, [key]: event.target.value }))} />
              <small>Separate entries with commas.</small></label>)}
          </div>
          <label>Career objective<textarea value={objective} onChange={(event) => setObjective(event.target.value)} rows={3} maxLength={360} /></label>
          <fieldset className="fact-editor"><legend>Preferred work modes</legend>
            <div className="actions">{modeOptions.map((mode) => <label className="check-label" key={mode}>
              <input type="checkbox" checked={workModes.includes(mode)} onChange={(event) => {
                const selected = event.target.checked
                setWorkModes((current) => selected ? [...current, mode] : current.filter((value) => value !== mode))
              }} />{mode}</label>)}</div>
          </fieldset>
          <div className="actions"><button className="button primary" disabled={save.waiting} type="submit">{save.waiting ? 'Saving…' : 'Confirm and save profile'}</button>
            <button className="button quiet" type="button" onClick={() => setStep(1)}>Back to review</button></div>
          <Feedback action={save} />
          {save.message && <ButtonLink to={{ ...dashboardSection('discover'), search }} icon="arrow-up-right">See founder matches</ButtonLink>}
        </form>
      </section>}
      {step === 0 && <section className="card section-card upload-card">
        <header className="section-head"><div><h2 tabIndex={-1}>Start with your résumé</h2><p>Use a text-based PDF up to 5 MB, or enter your details yourself.</p></div><Icon name="upload" /></header>
        <div className="section-body stack">
          <label className="file-field">Select PDF<input type="file" accept=".pdf,application/pdf" disabled={upload.waiting}
            onChange={(event) => {
              const file = event.currentTarget.files[0]
              if (!file) return
              setUploadName('')
              setText('')
              setConsent(false)
              setProvider(null)
              setSuggestions(null)
              upload.run(async () => { setText(await parsePdf(file)); setUploadName(file.name) })
            }} /><small>{upload.waiting ? 'Reading PDF…' : uploadName || 'Text-based PDFs work best.'}</small></label>
          <Feedback action={upload} />
          <details className="revision" open={uploadName ? true : undefined}><summary>Review or paste résumé text</summary>
            <label>CV text or excerpt<textarea value={text} rows={6} maxLength={24000} placeholder={'Skills: React, TypeScript\nProjects\nCandidate portfolio'} onChange={(event) => { setText(event.target.value); setConsent(false) }} />
              <small>Your PDF stays in your browser. Remove personal identifiers before sharing an excerpt with Gemini.</small></label>
          </details>
          {config.data?.geminiEnabled && <label className="check-label"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            Send this reviewed excerpt to Gemini for extraction. Google may use submitted text to improve its services.</label>}
          <div className="actions"><button className="button primary" type="button" disabled={upload.waiting || extraction.waiting || text.trim().length < 20 || facts.length >= 60}
            onClick={() => extraction.run(async () => {
              const draft = await api('/profile/extract', { method: 'POST', body: { text, consent } })
              setProvider(draft.provider)
              const hasSuggestions = Object.values(draft.profile || {}).some((value) => value?.length)
              setSuggestions(hasSuggestions ? draft.profile : null)
              if (!draft.facts.length && !hasSuggestions) throw new Error('No supported facts were found. Add them manually or use headings such as Skills, Education, Experience, and Projects.')
              setFacts((items) => {
                const known = new Set(items.map((item) => `${item.kind}:${item.title.toLowerCase()}:${item.organization || ''}`))
                return [...items, ...draft.facts.filter((item) => !known.has(`${item.kind}:${item.title.toLowerCase()}:${item.organization || ''}`)).map(withLocalKey)].slice(0, 60)
              })
            }, 'Review the suggestions or continue to check the details.')}>{extraction.waiting ? 'Reading your background…' : 'Extract profile details'}</button>
            <button className="button" type="button" disabled={upload.waiting || extraction.waiting} onClick={() => setStep(1)}>{facts.length ? 'Continue to review' : 'Enter details manually'}</button></div>
          {provider && <Badge tone={provider === 'gemini' ? 'lilac' : 'neutral'}>{provider === 'gemini' ? 'Gemini-assisted suggestions' : 'Suggestions from résumé text'}</Badge>}
          <Feedback action={extraction} />
          {suggestions && <div className="subtle-panel stack">
            <strong>Review profile suggestions</strong>
            <dl className="details-list">{Object.entries(suggestions).filter(([, value]) => value?.length).map(([key, value]) =>
              <div key={key}><dt>{preferenceFields[key]?.[0] || ({ displayName: 'Name', careerObjective: 'Career objective', workModes: 'Work modes' })[key]}</dt>
                <dd>{Array.isArray(value) ? value.join(', ') : value}</dd></div>)}</dl>
            <div className="actions"><button type="button" className="button" onClick={applySuggestions}>Apply to profile form</button>
              <button type="button" className="button quiet" onClick={() => setSuggestions(null)}>Dismiss suggestions</button></div>
          </div>}
        </div>
      </section>}
    </div>
  </>
}

export function Profile() {
  const { user } = useOutletContext()
  const resource = useResource('/profile')
  return <Resource resource={resource}>{(profile) => <ProfileForm initial={profile} accountName={user.name} />}</Resource>
}
