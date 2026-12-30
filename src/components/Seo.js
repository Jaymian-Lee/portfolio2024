import { useEffect } from 'react';
import socialPreview from '../data/social-preview.json';

const SITE_URL = 'https://www.jaymian-lee.nl';
const SITE_NAME = 'Jaymian-Lee Reinartz Portfolio';
const DEFAULT_IMAGE = `${SITE_URL}${socialPreview.path}`;

const upsertMeta = (selector, attributes) => {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    document.head.appendChild(tag);
  }

  Object.entries(attributes).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      tag.setAttribute(key, value);
    }
  });

  return tag;
};

const upsertLink = (selector, attributes) => {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('link');
    document.head.appendChild(tag);
  }

  Object.entries(attributes).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      tag.setAttribute(key, value);
    }
  });

  return tag;
};

const removeStaleScripts = (selector, keepId) => {
  document.head.querySelectorAll(selector).forEach((node) => {
    if (keepId && node.getAttribute('data-seo-id') === keepId) return;
    node.remove();
  });
};

export default function Seo({
  title,
  description,
  canonicalPath = '/',
  image = DEFAULT_IMAGE,
  imageAlt = socialPreview.alt,
  language = 'en',
  type = 'website',
  noIndex = false,
  keywords = '',
  jsonLd = null,
  author = 'Jaymian-Lee Reinartz',
  alternatePaths: paths = null,
  defaultLocalePath = null
}) {
  // Page controls frequently recreate this pair without changing either URL.
  const en = paths?.en;
  const nl = paths?.nl;
  useEffect(() => {
    const alternatePaths = en && nl ? { en, nl } : null;
    const canonicalUrl = canonicalPath.startsWith('http')
      ? canonicalPath
      : `${SITE_URL}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`;
    const robotsContent = noIndex
      ? 'noindex,follow'
      : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';

    document.title = title;
    document.documentElement.setAttribute('lang', language);

    upsertMeta('meta[name="description"]', { name: 'description', content: description });
    upsertMeta('meta[name="robots"]', { name: 'robots', content: robotsContent });
    upsertMeta('meta[name="author"]', { name: 'author', content: author });

    document.head.querySelectorAll('meta[name="keywords"]').forEach((tag) => tag.remove());
    if (keywords) upsertMeta('meta[name="keywords"]', { name: 'keywords', content: keywords });

    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: title });
    upsertMeta('meta[property="og:description"]', { property: 'og:description', content: description });
    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: type });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl });
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: image });
    upsertMeta('meta[property="og:image:alt"]', { property: 'og:image:alt', content: imageAlt });
    document.head.querySelectorAll('meta[property="og:image:width"], meta[property="og:image:height"], meta[property="og:image:type"]').forEach((tag) => tag.remove());
    if (image === DEFAULT_IMAGE || image.includes('/projects/og/')) {
      upsertMeta('meta[property="og:image:width"]', { property: 'og:image:width', content: '1200' });
      upsertMeta('meta[property="og:image:height"]', { property: 'og:image:height', content: '630' });
      upsertMeta('meta[property="og:image:type"]', { property: 'og:image:type', content: 'image/png' });
    }
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: SITE_NAME });
    upsertMeta('meta[property="og:locale"]', { property: 'og:locale', content: language === 'nl' ? 'nl_NL' : 'en_US' });
    document.head.querySelectorAll('meta[property="og:locale:alternate"]').forEach((tag) => tag.remove());
    if (alternatePaths) {
      Object.keys(alternatePaths)
        .filter((locale) => locale !== language)
        .forEach((locale) => {
          const alternateLocale = locale === 'nl' ? 'nl_NL' : 'en_US';
          const tag = document.createElement('meta');
          tag.setAttribute('property', 'og:locale:alternate');
          tag.setAttribute('content', alternateLocale);
          document.head.appendChild(tag);
        });
    }

    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: title });
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: description });
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: image });
    upsertMeta('meta[name="twitter:image:alt"]', { name: 'twitter:image:alt', content: imageAlt });

    upsertLink('link[rel="canonical"]', { rel: 'canonical', href: canonicalUrl });

    document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((tag) => tag.remove());
    if (alternatePaths) {
      Object.entries(alternatePaths).forEach(([locale, path]) => {
        const href = path.startsWith('http')
          ? path
          : `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
        const link = document.createElement('link');
        link.setAttribute('rel', 'alternate');
        link.setAttribute('hreflang', locale);
        link.setAttribute('href', href);
        link.setAttribute('data-seo-alternate', 'true');
        document.head.appendChild(link);
      });

      const xDefaultPath = defaultLocalePath || alternatePaths.en;
      if (xDefaultPath) {
        const href = xDefaultPath.startsWith('http')
          ? xDefaultPath
          : `${SITE_URL}${xDefaultPath.startsWith('/') ? xDefaultPath : `/${xDefaultPath}`}`;
        const link = document.createElement('link');
        link.setAttribute('rel', 'alternate');
        link.setAttribute('hreflang', 'x-default');
        link.setAttribute('href', href);
        link.setAttribute('data-seo-alternate', 'true');
        document.head.appendChild(link);
      }
    }

    if (jsonLd) {
      let script = document.head.querySelector('script[data-seo-jsonld="true"]');
      if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-seo-jsonld', 'true');
        document.head.appendChild(script);
      }
      script.setAttribute('data-seo-id', title);
      script.textContent = JSON.stringify(jsonLd);
      removeStaleScripts('script[data-seo-jsonld="true"]', title);
    }
  }, [en, nl, author, canonicalPath, defaultLocalePath, description, image, imageAlt, jsonLd, language, keywords, noIndex, title, type]);

  return null;
}
