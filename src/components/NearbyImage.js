import React, { useEffect, useRef, useState } from 'react';

// Native lazy loading may fetch several screens of full-size screenshots.
// Reserve their layout and start decoding just before they scroll into view.
export default function NearbyImage({ src, srcSet, alt, ...props }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (visible) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    }, { rootMargin: '220px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);
  return <img {...props} ref={ref} alt={alt} decoding="async"
    srcSet={visible ? srcSet : undefined} src={visible ? src : undefined} />;
}
