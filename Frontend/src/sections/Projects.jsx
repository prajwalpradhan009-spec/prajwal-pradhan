import React from 'react'
import { Github, Globe, AudioLines, Monitor } from 'lucide-react'
import { projects } from '../data/projects'

function followNorthstarPointer(event) {
  if (event.pointerType === 'touch') return
  const target = event.currentTarget
  const bounds = target.getBoundingClientRect()
  const x = (event.clientX - bounds.left) / bounds.width - 0.5
  const y = (event.clientY - bounds.top) / bounds.height - 0.5
  target.style.setProperty('--follow-x', x)
  target.style.setProperty('--follow-y', y)
}

function resetNorthstarPointer(event) {
  event.currentTarget.style.removeProperty('--follow-x')
  event.currentTarget.style.removeProperty('--follow-y')
}

const northstarMotion = {
  onPointerMove: followNorthstarPointer,
  onPointerLeave: resetNorthstarPointer,
  onPointerCancel: resetNorthstarPointer,
}

function Artwork({ project }) {
  if (project.theme === 'pdf')
    return (
      <div className="northstar-preview" {...northstarMotion}>
        <img
          loading="lazy"
          src="/media/northstar-preview.png"
          width="1672"
          height="941"
          alt="NorthStar — Your files. Made simple."
        />
      </div>
    )
  if (project.theme === 'store')
    return (
      <img
        loading="lazy"
        src="/media/novacart.webp"
        alt={project.title + ' brand artwork'}
      />
    )
  if (project.theme === 'voice')
    return (
      <div className="voice-art" aria-hidden="true">
        <AudioLines size={25} />
        <div className="waveform">
          {Array.from({ length: 43 }, (_, i) => (
            <i
              key={i}
              style={{ height: 12 + Math.abs(Math.sin(i * 1.71) * Math.cos(i * 0.22)) * 80 + '%' }}
            />
          ))}
        </div>
        <small className="mono">Whisper / Ollama / Kokoro</small>
      </div>
    )
  return (
    <div className="folio-art" aria-hidden="true">
      <Monitor size={22} />
      <b>DEVELOPER</b>
      <img src="/media/portrait.webp" alt="" className="cutout" loading="lazy" />
    </div>
  )
}

function ProjectCard({ project, index }) {
  const wholeCard = project.theme === 'pdf'
  const Card = wholeCard ? 'a' : 'article'
  const GithubButton = wholeCard ? 'span' : 'a'
  const Preview = wholeCard ? 'div' : 'a'
  const buttonLink = {
    href: project.url,
    target: '_blank',
    rel: wholeCard ? 'noopener noreferrer' : 'noreferrer',
  }
  const repositoryLink = { ...buttonLink, 'aria-label': 'Explore ' + project.title + ' on GitHub' }
  return (
    <Card
      {...(wholeCard && repositoryLink)}
      className={'project-card project-' + project.theme}
      style={{ '--order': index }}
    >
      <div className="project-info">
        <p className="mono project-type">
          {String(index + 1).padStart(2, '0')} <span>/</span> {project.category}
        </p>
        <h3>{project.title}</h3>
        <p className="description">{project.description}</p>
        <ul className="chips">
          {project.stack.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <div className="project-links" {...(wholeCard && northstarMotion)}>
          <GithubButton className="pill" {...(!wholeCard && buttonLink)}>
            <Github size={15} />
            GitHub
          </GithubButton>
          {!wholeCard && project.live && (
            <a href={project.live} className="pill outline">
              <Globe size={15} />
              Live site
            </a>
          )}
        </div>
      </div>
      <Preview className="project-art" data-view {...(!wholeCard && repositoryLink)}>
        <Artwork project={project} />
      </Preview>
    </Card>
  )
}

export default function Projects() {
  return (
    <section id="projects" className="projects">
      <div className="section-wrap">
        <div className="kicker">
          <i className="signal" />
          Selected work
        </div>
        <div className="section-heading">
          <h2 className="section-title">
            Projects<span>.</span>
          </h2>
          <span className="mono">({String(projects.length).padStart(2, '0')} projects)</span>
        </div>
        <div className="project-stack">
          {projects.map((p, i) => (
            <ProjectCard key={p.repo} project={p} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}
