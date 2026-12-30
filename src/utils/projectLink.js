import { getProjectCasePath } from '../data/projectCases';
import { localizePath } from './locale';
import { flightLink } from './polderhop';

export const projectLink = (slug, language) =>
  slug === 'polderhop' ? flightLink(language) : localizePath(getProjectCasePath(slug), language);
