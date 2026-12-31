import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import AnimatedIcon from '../components/AnimatedIcon';
import NearbyImage from '../components/NearbyImage';
import FloatingUtilityBar from '../components/FloatingUtilityBar';
import Seo from '../components/Seo';
import { projectLink } from '../utils/projectLink';
import NotFoundPage from './NotFoundPage';
import { getProjectCase, getProjectCasePath, projectCases } from '../data/projectCases';
import { createBreadcrumbSchema, createWebPageSchema, createWebsiteSchema, siteSeo } from '../data/seo';
import { getAlternateLocalePaths, getLanguageSwitchPath, getLocaleFromPathname, localizePath } from '../utils/locale';
import './ProjectCasePage.css';

const copy = {
  en: {
    back: 'Back to portfolio', role: 'Role', period: 'Timeline', status: 'Status', brief: 'The brief', approach: 'The approach', focus: 'What shaped the build', outcome: 'Why it matters', visit: 'Visit project', related: 'More work', viewCase: 'View case', mail: 'Start a conversation', ask: 'Ask about a project'
  },
  nl: {
    back: 'Terug naar portfolio', role: 'Rol', period: 'Periode', status: 'Status', brief: 'De opdracht', approach: 'De aanpak', focus: 'Wat de build vormgaf', outcome: 'Waarom dit telt', visit: 'Bezoek project', related: 'Meer werk', viewCase: 'Bekijk case', mail: 'Start een gesprek', ask: 'Vraag over een project'
  }
};

export default function ProjectCasePage() {
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const language = getLocaleFromPathname(location.pathname);
  const isNl = language === 'nl';
  const [theme, setTheme] = useState(() => localStorage.getItem('portfolio-theme') === 'light' ? 'light' : 'dark');
  const project = getProjectCase(slug);
  const t = copy[language] || copy.en;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('lang', language);
    localStorage.setItem('portfolio-theme', theme);
  }, [language, theme]);

  if (!project) return <NotFoundPage />;

  const content = project[language] || project.en;
  const canonicalPath = localizePath(getProjectCasePath(project.slug), language);
  const alternatePaths = getAlternateLocalePaths(canonicalPath);
  const pageUrl = `${siteSeo.siteUrl}${canonicalPath}`;
  const imageUrl = `${siteSeo.siteUrl}${project.image}`;
  const visitHref = project.previewOnly ? '#case-gallery' : project.slug === 'polderhop' ? projectLink(project.slug, language) : project.url;
  const visitLabel = project.previewOnly ? (isNl ? 'Bekijk projectbeelden' : 'View project images') : (content.visit || t.visit);
  const jsonLd = [
    createWebsiteSchema({ language: ['en', 'nl'] }),
    createWebPageSchema({ name: `${project.name} | ${content.label}`, url: pageUrl, description: content.intro, language: isNl ? 'nl-NL' : 'en-US', image: imageUrl }),
    createBreadcrumbSchema([
      { name: 'Jaymian-Lee Reinartz', item: `${siteSeo.siteUrl}${localizePath('/', language)}` },
      { name: isNl ? 'Projecten' : 'Projects', item: `${siteSeo.siteUrl}${localizePath('/', language)}#projects` },
      { name: project.name, item: pageUrl }
    ]),
    {
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      name: project.name,
      description: content.intro,
      image: imageUrl,
      ...(project.updatedAt ? { dateModified: project.updatedAt } : {}),
      url: pageUrl,
      creator: { '@id': `${siteSeo.siteUrl}/#person` },
      inLanguage: isNl ? 'nl-NL' : 'en-US',
      keywords: [content.label, project.role, ...project[language].features.map((feature) => feature.title)].join(', ')
    }
  ];

  const toggleLanguage = () => navigate(getLanguageSwitchPath(location.pathname, isNl ? 'en' : 'nl', location.search, location.hash));
  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark');
  const relatedSlugs = project.relatedSlugs || (project.slug === 'deurwebshop' ? ['martijnkozijn', 'vizualy', 'slecto'] : project.slug === 'martijnkozijn' ? ['deurwebshop', 'slecto', 'corthex'] : null);
  const otherProjects = relatedSlugs ? relatedSlugs.map(getProjectCase) : projectCases.filter((item) => item.slug !== project.slug).slice(0, 3);

  return (
    <div className={`project-case-page project-case-page--${project.slug}`}>
      <Seo
        title={`${project.name} | ${content.label} | Jaymian-Lee Reinartz`}
        description={content.intro}
        canonicalPath={canonicalPath}
        image={imageUrl}
        imageAlt={`${project.name} project overview by Jaymian-Lee Reinartz`}
        language={language}
        type="article"
        keywords={`${project.name}, ${content.label}, Jaymian-Lee Reinartz, ${project.role}`}
        alternatePaths={alternatePaths}
        defaultLocalePath={getProjectCasePath(project.slug)}
        jsonLd={jsonLd}
      />

      <FloatingUtilityBar
        language={language}
        onToggleLanguage={toggleLanguage}
        theme={theme}
        onToggleTheme={toggleTheme}
        askLabel={isNl ? 'Mail' : 'Email'}
        askAriaLabel={t.ask}
        onAsk={() => { window.location.href = 'mailto:info@jaymian-lee.nl'; }}
        wordLee={{ href: localizePath('/word-lee', language), label: 'Word-Lee', hint: isNl ? 'Daily challenge' : 'Daily challenge' }}
      />

      <main>
        <section className="case-hero" style={{ '--case-image': `url(${project.preview || project.backdrop || project.image})` }}>
          <div className="case-hero-overlay" aria-hidden="true" />
          <div className="case-hero-inner">
            <Link className="case-back" to={localizePath('/', language) + '#projects'}><AnimatedIcon name="arrow-left" size={17} />{t.back}</Link>
            <div className="case-hero-grid">
              <div className="case-title-block">
                <p className="case-kicker">{content.label}</p>
                <h1>{project.displayName || project.name}</h1>
                <p className="case-intro">{content.intro}</p>
                <div className="case-actions">
                  <a className="case-primary-action" href={visitHref} target={project.previewOnly ? undefined : '_blank'} rel={project.previewOnly ? undefined : 'noreferrer'}>{visitLabel}<AnimatedIcon name="arrow-right" size={18} /></a>
                  <span className={`case-status ${project.status.toLowerCase()}`}><i aria-hidden="true" />{project.status}</span>
                </div>
              </div>
              <div className="case-logo-wrap">
                {project.logo ? <img className="case-logo" src={project.logo} alt={`${project.name} logo`} /> : <span className="case-monogram" aria-label={`${project.name} monogram`}>{project.monogram || project.name.slice(0, 2)}</span>}
              </div>
            </div>
          </div>
        </section>

        <section className="case-content">
          <div className="case-facts" aria-label={`${project.name} facts`}>
            <div><span>{t.role}</span><strong>{content.role || project.role}</strong></div>
            <div><span>{t.period}</span><strong>{isNl ? project.period.replace('May', 'Mei').replace('October', 'Oktober').replace('Late', 'Eind').replace('ongoing', 'heden') : project.period}</strong></div>
            <div><span>{t.status}</span><strong>{project.status}</strong></div>
          </div>

          {content.sections && <nav className="case-contents" aria-label={isNl ? 'Op deze pagina' : 'On this page'}>
            <span>{isNl ? 'Op deze pagina' : 'On this page'}</span>
            <a href="#case-story">{isNl ? 'Het project' : 'The project'}</a>
            <a href="#case-features-title">{isNl ? 'Wat het doet' : 'What it does'}</a>
            <a href="#case-gallery">{isNl ? 'In beeld' : 'In pictures'}</a>
            <a href="#case-deep-dive">{isNl ? 'Verdieping' : 'A closer look'}</a>
          </nav>}

          <div className="case-story-grid" id="case-story">
            <div className="case-story">
              <p className="case-section-label">01 / {t.brief}</p>
              <h2>{t.approach}</h2>
              <p>{content.story}</p>
            </div>
            <div className="case-outcome">
              <p className="case-section-label">02 / {t.outcome}</p>
              <p>{content.outcome}</p>
            </div>
          </div>

          <section className="case-features" aria-labelledby="case-features-title">
            <p className="case-section-label">03 / {t.focus}</p>
            <h2 id="case-features-title">{isNl ? 'Van idee naar een bruikbare ervaring.' : 'From idea to a usable experience.'}</h2>
            <ol>
              {content.features.map((feature, index) => (
                <li key={feature.title}>
                  <span>0{index + 1}</span>
                  <div><h3>{feature.title}</h3><p>{feature.text}</p></div>
                  <AnimatedIcon name="arrow-right" size={20} />
                </li>
              ))}
            </ol>
          </section>

          {project.gallery && <section className="case-gallery" id="case-gallery" aria-labelledby="case-gallery-title">
            <header className="case-gallery-heading">
              <p className="case-section-label">{isNl ? 'Projectbeelden' : 'Project images'}</p>
              <h2 id="case-gallery-title">{isNl ? 'Het project in beeld.' : 'A look at the project.'}</h2>
            </header>
            {project.gallery.map((shot) => <figure key={shot.image}>
              <a className="case-gallery-image" href={shot.image} target="_blank" rel="noreferrer" aria-label={`${isNl ? 'Bekijk afbeelding op volledig formaat' : 'View full-size image'}: ${shot[language] || shot.en}`}>
                <NearbyImage src={shot.preview || shot.image} alt={shot[language] || shot.en} width={shot.width} height={shot.height} />
              </a>
              <figcaption><span>{shot[language] || shot.en}</span>{shot.source && <a className="case-gallery-source" href={shot.source} target="_blank" rel="noreferrer">{isNl ? 'Bekijk bron' : 'View source'} <AnimatedIcon name="arrow-right" size={14} /></a>}</figcaption>
            </figure>)}
          </section>}

          {content.sections && <section className="case-deep-dive" id="case-deep-dive" aria-label={isNl ? 'Het verhaal achter het project' : 'Behind the project'}>
            {content.sections.map((section, index) => (
              <article className="case-chapter" key={section.title}>
                <div>
                  <p className="case-section-label">{String(index + 4).padStart(2, '0')} / {isNl ? 'Uitgelicht' : 'A closer look'}</p>
                  <h2>{section.title}</h2>
                </div>
                <div className="case-chapter-copy">
                  {section.icon && <img className="case-service-icon" src={section.icon} alt="" width="48" height="48" loading="lazy" />}
                  {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </article>
            ))}
          </section>}

          {project.artwork && <section className="case-identity" aria-labelledby="case-identity-title">
            <div className="case-character-lineup" aria-hidden="true">
              {project.artwork.map((src) => <img src={src} key={src} alt="" width="144" height="144" loading="lazy" />)}
            </div>
            <div>
              <p className="case-section-label">{isNl ? 'Visuele identiteit' : 'Visual identity'}</p>
              <h2 id="case-identity-title">{content.identityTitle}</h2>
              <p>{content.identityText}</p>
            </div>
          </section>}

          {content.closingTitle && <section className="case-play-cta" aria-labelledby="case-play-title">
            {project.logo && <img src={project.logo} alt="" width="56" height="56" loading="lazy" />}
            <h2 id="case-play-title">{content.closingTitle}</h2>
            <p>{content.closingText}</p>
            <a className="case-primary-action" href={visitHref} target={project.previewOnly ? undefined : '_blank'} rel={project.previewOnly ? undefined : 'noreferrer'}>{visitLabel}<AnimatedIcon name="arrow-right" size={18} /></a>
          </section>}

          <section className="case-related" aria-labelledby="case-related-title">
            <div><p className="case-section-label">{String(4 + (content.sections?.length || 0)).padStart(2, '0')} / {t.related}</p><h2 id="case-related-title">{isNl ? 'Andere builds in beweging.' : 'Other builds in motion.'}</h2></div>
            <div className="case-related-list">
              {otherProjects.map((item) => (
                <Link key={item.slug} to={projectLink(item.slug, language)} className="case-related-link">
                  {item.logo ? <img src={item.logo} alt="" loading="lazy" /> : <span className="case-related-monogram" aria-hidden="true">{item.monogram || item.name.slice(0, 2)}</span>}
                  <span><strong>{item.name}</strong><small>{(item[language] || item.en).label}</small></span>
                  <AnimatedIcon name="arrow-right" size={18} />
                </Link>
              ))}
            </div>
          </section>
        </section>
      </main>
    </div>
  );
      }
