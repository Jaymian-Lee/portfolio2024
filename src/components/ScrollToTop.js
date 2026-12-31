import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { observeVisibleLinks } from '../utils/prepareNavigation';

export default function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    return observeVisibleLinks();
  }, [pathname]);

  return null;
}
