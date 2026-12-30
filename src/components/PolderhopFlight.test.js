import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import PolderhopFlight from './PolderhopFlight';
import { getProjectCase } from '../data/projectCases';

jest.mock('react-router-dom', () => ({ useLocation: jest.fn() }), { virtual: true });

beforeEach(() => {
  sessionStorage.clear();
  window.matchMedia = () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});

test('the balloon changes language, stays dismissed across routes, and comes back next session', () => {
  useLocation.mockReturnValue({ pathname: '/nl' });
  const page = render(<PolderhopFlight />);
  const url = getProjectCase('polderhop').url;
  expect(screen.getByRole('link', { name: /Speel Polderhop/ }).href).toBe(url);
  useLocation.mockReturnValue({ pathname: '/lab' });
  page.rerender(<PolderhopFlight />);
  expect(screen.getByRole('link', { name: /Play Polderhop/ }).href).toBe(url + '?lab=en');
  fireEvent.click(screen.getByRole('button', { name: /Hide Polderhop/ }));
  expect(screen.queryByRole('link')).toBeNull();
  page.unmount();
  useLocation.mockReturnValue({ pathname: '/nl/word-lee' });
  const reloaded = render(<PolderhopFlight />);
  expect(screen.queryByRole('link')).toBeNull();
  reloaded.unmount();
  sessionStorage.clear();
  render(<PolderhopFlight />);
  expect(screen.getByRole('link', { name: /Speel Polderhop/ }).href).toBe(url);
});
