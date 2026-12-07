import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './icons'
import { Avatar, ButtonLink } from './ui'

const steps = [
  { title: 'Build your profile', tab: 'Profile', icon: 'user', text: 'Import a résumé or add your background by hand. Review the details before they shape your recommendations.' },
  { title: 'Find relevant founders', tab: 'Discover', icon: 'search', text: 'See founders ranked against your skills, target roles, interests, and documented professional background.' },
  { title: 'Write your introduction', tab: 'Draft', icon: 'mail', text: 'Start with a draft grounded in your experience. Check the sources, edit the message, and approve the version you want to test.' },
]

const founders = [
  { name: 'Ira Rao', company: 'Fieldnote Systems', role: 'Co-founder, Engineering', city: 'Bengaluru', score: 85, evidence: 'React · Developer tools', product: 'Fieldnote builds debugging tools for frontend teams.' },
  { name: 'Kabir Shah', company: 'Index Harbour', role: 'Founder, Product', city: 'Mumbai', score: 60, evidence: 'Frontend engineering', product: 'Index Harbour builds dashboards for small operations teams.' },
  { name: 'Mina Sen', company: 'Commonstack Labs', role: 'Co-founder', city: 'Pune', score: 25, evidence: 'Developer tools', product: 'Commonstack builds software for developer communities.' },
]

function DemoDraft({ founder }) {
  const [subject, setSubject] = useState(`Frontend internship inquiry · ${founder.company}`)
  const [message, setMessage] = useState(`Hi ${founder.name.split(' ')[0]},\n\nI’m Neha, a frontend developer who built an accessibility checker in React. I’d love to hear how your team approaches its product and whether I could contribute to an internship project.\n\nBest,\nNeha`)
  const [reviewed, setReviewed] = useState(false)
  return <div className="demo-draft">
    <div className="demo-writer">
      <label>Subject<input value={subject} onChange={(event) => { setSubject(event.target.value); setReviewed(false) }} /></label>
      <label>Message<textarea rows={6} value={message} onChange={(event) => { setMessage(event.target.value); setReviewed(false) }} /></label>
    </div>
    <p className="demo-evidence"><strong>Example context</strong> {founder.product}</p>
    <button type="button" className="button primary" onClick={() => setReviewed(true)} disabled={reviewed || !subject.trim() || !message.trim()}>
      {reviewed ? 'Example reviewed' : 'Review example draft'}
    </button>
  </div>
}

function ProductPreview({ step, setStep }) {
  const [selected, setSelected] = useState(0)
  return <div id="product-preview" className="preview-frame" aria-label="Interactive product preview">
    <div className="preview-window">
      <header className="preview-bar"><strong>optrix.</strong><span>Interactive demo</span></header>
      <nav className="preview-nav" aria-label="Preview stages">{steps.map((item, index) =>
        <button key={item.tab} type="button" aria-pressed={step === index} onClick={() => setStep(index)}><Icon name={item.icon} size={15} />{item.tab}</button>
      )}</nav>
      <div className="preview-content">
        {step === 0 && <>
          <div className="preview-title"><div><p className="eyebrow">Sample profile</p><h2>Review your background</h2></div><Avatar name="Neha Iyer" /></div>
          <details className="revision preview-resume"><summary>View example résumé text</summary>
            <p>Neha Iyer · Frontend engineer. Skills in React and accessibility testing. Built an accessibility checker in React.</p>
          </details>
          <dl className="preview-profile">
            <div><dt>Name</dt><dd>Neha Iyer</dd></div><div><dt>Target role</dt><dd>Frontend engineer</dd></div>
            <div><dt>Skills</dt><dd>React, accessibility testing</dd></div><div><dt>Project</dt><dd>Built an accessibility checker</dd></div>
          </dl>
          <button type="button" className="button primary" onClick={() => setStep(1)}>See example matches <Icon name="arrow-up-right" size={15} /></button>
        </>}
        {step === 1 && <>
          <div className="preview-title"><div><p className="eyebrow">Ranked directory</p><h2>Founder matches</h2></div><span className="preview-tag">Example data</span></div>
          <div className="preview-table">
            <div className="preview-table-label"><span>Founder</span><span>Relevance</span></div>
            {founders.map((founder, index) => <button className="preview-person" type="button" key={founder.name}
              onClick={() => { setSelected(index); setStep(2) }} aria-label={`Preview a draft for ${founder.name}`}>
              <span className="person"><Avatar name={founder.name} /><span><strong>{founder.name}</strong><small>{founder.company} · {founder.city}</small></span></span>
              <span className="preview-score"><strong>{founder.score}</strong><small>{founder.evidence}</small></span>
            </button>)}
          </div>
          <p className="preview-hint"><Icon name="info" size={15} />Select a founder to try the writing workspace.</p>
        </>}
        {step === 2 && <>
          <div className="preview-title"><div><p className="eyebrow">{founders[selected].company}</p><h2>Draft for {founders[selected].name}</h2><small>{founders[selected].role}</small></div></div>
          <DemoDraft key={selected} founder={founders[selected]} />
        </>}
      </div>
      <footer className="preview-footer">Fictional examples. Preview activity stays on this page.</footer>
    </div>
  </div>
}

const questions = [
  ['Who is Optrix for?', 'Students and early-career professionals exploring internships, first roles, and project opportunities with Indian startups.'],
  ['How are founders ranked?', 'Optrix compares your confirmed profile with documented company and founder facts. You can inspect the score and the sources behind it.'],
  ['Do I need to upload a résumé?', 'You can enter your background manually or review suggestions from a text-based PDF. The original PDF stays in your browser.'],
  ['Can Optrix email a founder?', 'The email workspace supports self-tests to an authorised account address after you approve a revision. Founder details and draft text are available for your own review.'],
]

export function LandingPage({ user }) {
  const [step, setStep] = useState(1)
  const destination = user ? '/dashboard' : '/register'
  return <>
    <section className="landing public-container">
      <div className="landing-intro">
        <p className="eyebrow brand-line">Intelligence meets opportunity.</p>
        <h1>Your next opportunity starts with the <em>right connection.</em></h1>
        <p>Find Indian startup founders relevant to your background, see what you have in common, and write a thoughtful first email.</p>
        <div className="actions">
          <ButtonLink primary to={destination} icon="arrow-up-right">{user ? 'Open workspace' : 'Get started'}</ButtonLink>
          <a className="button quiet" href="#how-it-works">See how it works</a>
        </div>
      </div>
      <ProductPreview step={step} setStep={setStep} />
    </section>
    <section className="public-container workflow" id="how-it-works" aria-labelledby="workflow-title">
      <header className="editorial-head"><p className="eyebrow">The workflow</p><h2 id="workflow-title">From background to introduction.</h2></header>
      <ol className="workflow-steps">{steps.map((item, index) => <li key={item.title}>
        <span className="workflow-number">0{index + 1}</span><h3>{item.title}</h3><p>{item.text}</p>
        <a className="text-link" href="#product-preview" onClick={() => setStep(index)}>Preview {item.tab.toLowerCase()} <Icon name="arrow-up-right" size={14} /></a>
      </li>)}</ol>
    </section>
    <section className="source-band" aria-labelledby="source-title"><div className="public-container source-band-inner">
      <header className="editorial-head"><p className="eyebrow">Data transparency</p><h2 id="source-title">See what each match is based on.</h2></header>
      <div className="source-band-copy"><p>Company descriptions, founder backgrounds, and professional facts link back to public sources wherever evidence is available.</p>
        <p>Publication history, domain routing, and mailbox evidence have separate statuses, so you can assess a contact in context.</p>
        <Link className="text-link" to="/sample">Browse the sourced directory <Icon name="arrow-up-right" size={16} /></Link></div>
    </div></section>
    <section className="public-container faq-grid" id="questions" aria-labelledby="faq-title">
      <header className="editorial-head"><p className="eyebrow">Before you start</p><h2 id="faq-title">Common questions.</h2></header>
      <div>{questions.map(([question, answer]) => <details className="public-faq" key={question}>
        <summary>{question}<Icon name="plus" size={17} /></summary><p>{answer}</p>
      </details>)}</div>
    </section>
    <section className="public-container public-cta"><h2>Find founders worth getting to know.</h2>
      <ButtonLink primary to={destination} icon="arrow-up-right">{user ? 'Open workspace' : 'Get started'}</ButtonLink>
    </section>
    <footer className="public-container public-footer">
      <div><Link className="footer-brand" to="/">optrix.</Link><p>Intelligence meets opportunity.</p></div>
      <nav aria-label="Footer"><a href="#how-it-works">How it works</a><Link to="/sample">Sample directory</Link><Link to={user ? '/dashboard' : '/login'}>{user ? 'Workspace' : 'Sign in'}</Link></nav>
    </footer>
  </>
}
