import { homeRequest } from './request.js';

// In production this runs before the inline font, styles and game module
// have finished downloading. The game consumes this same promise once.
window.polderhopHome = homeRequest();
window.polderhopHome.catch(() => {}); // send() handles errors when the UI is ready.
