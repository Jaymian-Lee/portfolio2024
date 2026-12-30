import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SiteChrome from '../components/SiteChrome';
import PlatformIcon from '../components/PlatformIcon';
import AnimatedIcon from '../components/AnimatedIcon';
import LabBackLink from '../components/LabBackLink';
import Seo from '../components/Seo';
import { createBreadcrumbSchema, createWebPageSchema, createWebsiteSchema, siteSeo } from '../data/seo';
import { getAlternateLocalePaths, getLocaleFromPathname, localizePath } from '../utils/locale';
import './StreamPages.css';

const DEFAULT_FILTERS = {
  twitch: true,
  tiktok: false,
  youtube: true
};

const platformLabel = {
  twitch: 'Twitch',
  tiktok: 'TikTok',
  youtube: 'YouTube'
};


function UserHoverCard({ message }) {
  const meta = message?.metadata || {};
  return (
    <div className="stream-user-hover-card" role="tooltip">
      <strong>{message.author}</strong>
      {message.username && <p>@{message.username}</p>}
      {meta.channelId && <p>Channel: {meta.channelId}</p>}
      {message.platform === 'twitch' && (
        <>
          <p>Mod: {meta.isMod ? 'Ja' : 'Nee'}</p>
          <p>Sub: {meta.isSubscriber ? 'Ja' : 'Nee'}</p>
          <p>VIP: {meta.isVip ? 'Ja' : 'Nee'}</p>
          {Array.isArray(meta.badges) && meta.badges.length > 0 && (
            <p>Badges: {meta.badges.map((badge) => badge.label).join(', ')}</p>
          )}
        </>
      )}
      {message.platform === 'youtube' && (
        <>
          <p>Owner: {meta.isChatOwner ? 'Ja' : 'Nee'}</p>
          <p>Moderator: {meta.isChatModerator ? 'Ja' : 'Nee'}</p>
          <p>Sponsor: {meta.isChatSponsor ? 'Ja' : 'Nee'}</p>
        </>
      )}
    </div>
  );
}

// Keep a single request in flight per feed. Identical replies need no parsing
// or state updates, even when the feed contains hundreds of messages.
function useChatFeed(url, interval) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let previous;
    let pending;
    const poll = async () => {
      if (document.hidden || pending) return;
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404
          ? 'Chat API route ontbreekt op de live server.' : 'Kon chatberichten niet laden.');
        const raw = await response.text();
        if (pending !== controller) return;
        if (raw !== previous) {
          setData(JSON.parse(raw));
          previous = raw;
        }
        setError('');
      } catch (err) {
        if (pending === controller) setError(err.message || 'Kon chatberichten niet laden.');
      } finally {
        clearTimeout(timeout);
        if (pending === controller) pending = null;
      }
    };
    poll();
    const id = setInterval(poll, interval);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', poll);
      pending?.abort();
      pending = null;
    };
  }, [url, interval]);
  return { data, error };
}

export default function StreamChatPage() {
  const location = useLocation();
  const language = getLocaleFromPathname(location.pathname);
  const isNl = language === 'nl';
  const canonicalPath = localizePath('/stream/chat', language);
  const alternatePaths = getAlternateLocalePaths(canonicalPath);
  const t = useMemo(() => (isNl ? {
    title: 'Streamchat', description: 'Gecombineerde live-chat voor Twitch-, TikTok- en YouTube-streamberichten.',
    heading: 'Gecombineerde live-chat', lead: 'Zet platformen aan of uit en bekijk alle berichten in één feed.',
    connected: 'verbonden', disconnected: 'niet verbonden', filters: 'Chatfilters', noMessages: 'Nog geen berichten voor de geselecteerde platformen.',
    backDashboard: 'Terug naar stream-dashboard', backHome: 'Terug naar home'
  } : {
    title: 'Stream Chat', description: 'Combined live chat view for Twitch, TikTok, and YouTube stream messages.',
    heading: 'Combined live chat', lead: 'Turn platforms on or off and see every message in one feed.',
    connected: 'connected', disconnected: 'disconnected', filters: 'Chat filters', noMessages: 'No messages for the selected platforms yet.',
    backDashboard: 'Back to stream dashboard', backHome: 'Back to home'
  }), [isNl]);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const activePlatforms = useMemo(
    () => Object.entries(filters).filter(([, enabled]) => enabled).map(([key]) => key),
    [filters]
  );
  const pageJsonLd = useMemo(() => ({
    '@context': 'https://schema.org',
    '@graph': [
      createWebsiteSchema({ language: ['en', 'nl'] }),
      createWebPageSchema({
        name: t.title,
        url: `${siteSeo.siteUrl}${canonicalPath}`,
        description: t.description,
        language: isNl ? 'nl-NL' : 'en-US'
      }),
      createBreadcrumbSchema([
        { name: 'Home', item: `${siteSeo.siteUrl}${localizePath('/', language)}` },
        { name: isNl ? 'Stream-dashboard' : 'Stream Dashboard', item: `${siteSeo.siteUrl}${localizePath('/stream', language)}` },
        { name: t.title, item: `${siteSeo.siteUrl}${canonicalPath}` }
      ])
    ]
  }), [canonicalPath, isNl, language, t]);

  const { data: config } = useChatFeed('/api/stream/chat/config', 2000);
  const query = new URLSearchParams({ platforms: activePlatforms.join(','), limit: '200' });
  const { data, error: lastError } = useChatFeed('/api/stream/chat/messages?' + query, 1000);
  const messages = Array.isArray(data?.messages) ? data.messages : [];
  const time = useMemo(() => new Intl.DateTimeFormat(isNl ? 'nl-NL' : 'en-US', {
    hour: 'numeric', minute: '2-digit', second: '2-digit'
  }), [isNl]);

  const formatTime = timestamp => {
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? 'Invalid Date' : time.format(date);
  };

  const toggle = (platform) => {
    setFilters((prev) => ({ ...prev, [platform]: !prev[platform] }));
  };

  return (
    <SiteChrome>
      <Seo
        title={`${t.title} | Jaymian-Lee Reinartz`}
        description={t.description}
        canonicalPath={canonicalPath}
        language={language}
        alternatePaths={alternatePaths}
        defaultLocalePath={alternatePaths.en}
        image={siteSeo.socialImage}
        imageAlt={siteSeo.socialImageAlt}
        jsonLd={pageJsonLd}
      />

      <main className="stream-shell ui-page">
        <section className="stream-card ui-panel">
          <LabBackLink to={localizePath('/lab', language)}>{isNl ? 'Terug naar The Lab' : 'Back to The Lab'}</LabBackLink>
          <p className="stream-kicker">{t.title}</p>
          <h1>{t.heading}</h1>
          <p>{t.lead}</p>

          <div className="stream-status-row">
            <span className={`stream-status-pill ${(config?.platforms?.twitch?.connected) ? 'ok' : 'warn'}`}>
              <span className="platform-symbol"><PlatformIcon platform="twitch" /></span>
              Twitch {config?.platforms?.twitch?.connected ? t.connected : t.disconnected}
            </span>
            <span className={`stream-status-pill ${(config?.platforms?.tiktok?.connected) ? 'ok' : 'warn'}`}>
              <span className="platform-symbol"><PlatformIcon platform="tiktok" /></span>
              TikTok {config?.platforms?.tiktok?.connected ? t.connected : t.disconnected}
            </span>
            <span className={`stream-status-pill ${(config?.platforms?.youtube?.connected) ? 'ok' : 'warn'}`}>
              <span className="platform-symbol"><PlatformIcon platform="youtube" /></span>
              YouTube {config?.platforms?.youtube?.connected ? t.connected : t.disconnected}
            </span>
          </div>

          <div className="stream-filters" role="group" aria-label={t.filters}>
            {Object.keys(DEFAULT_FILTERS).map((platform) => (
              <label key={platform} className="stream-filter">
                <input type="checkbox" checked={filters[platform]} onChange={() => toggle(platform)} />
                <span><span className="platform-symbol"><PlatformIcon platform={platform} /></span> {platformLabel[platform]}</span>
              </label>
            ))}
          </div>

          <div className="stream-chat-feed" role="log" aria-live="polite">
            {messages.length === 0 && <p className="stream-muted">{t.noMessages}</p>}

            {messages.map((message) => (
              <article key={message.id} className={`stream-message platform-${message.platform}`}>
                <header>
                  <span className="platform-pill"><span className="platform-symbol"><PlatformIcon platform={message.platform} /></span> {platformLabel[message.platform] || message.platform}</span>
                  <div className="stream-author-wrap" style={{ color: message?.metadata?.color || 'inherit' }}>
                    <strong>{message.author}</strong>
                    <UserHoverCard message={message} />
                  </div>
                  <time>{formatTime(message.timestamp)}</time>
                </header>
                <p>{message.text}</p>
              </article>
            ))}
          </div>

          {lastError && <p className="stream-error">{lastError}</p>}

          <div className="stream-actions">
            <Link className="stream-link" to={localizePath('/stream', language)}><AnimatedIcon name="arrow-left" size={16} />{t.backDashboard}</Link>
            <Link className="stream-link" to={localizePath('/', language)}><AnimatedIcon name="arrow-left" size={16} />{t.backHome}</Link>
          </div>
        </section>
      </main>
    </SiteChrome>
  );
}
