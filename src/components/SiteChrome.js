import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import FloatingUtilityBar from './FloatingUtilityBar';
import { getLanguageSwitchPath, getLocaleFromPathname } from '../utils/locale';

export default function SiteChrome({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const language = getLocaleFromPathname(location.pathname);
  const [theme, setTheme] = useState(() => localStorage.getItem('portfolio-theme') === 'light' ? 'light' : 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('portfolio-theme', theme);
  }, [theme]);

  return (
    <>
      <FloatingUtilityBar
        language={language}
        onToggleLanguage={() => navigate(getLanguageSwitchPath(location.pathname, language === 'en' ? 'nl' : 'en', location.search, location.hash))}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        askLabel={language === 'nl' ? 'Mail' : 'Email'}
        askAriaLabel={language === 'nl' ? 'Stuur een e-mail' : 'Send an email'}
        onAsk={() => { window.location.href = 'mailto:info@jaymian-lee.nl'; }}
      />

      {children}
    </>
  );
}
