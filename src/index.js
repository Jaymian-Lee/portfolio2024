import './polyfills';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import './styles/design-system.css';
import PolderhopFlight from './components/PolderhopFlight';
import ScrollToTop from './components/ScrollToTop';

const App = React.lazy(() => import('./App'));
const DailyWordPage = React.lazy(() => import('./pages/DailyWordPage'));
const ToepenPage = React.lazy(() => import('./pages/ToepenPage'));
const PestenPage = React.lazy(() => import('./pages/PestenPage'));
const StreamDashboardPage = React.lazy(() => import('./pages/StreamDashboardPage'));
const StreamChatPage = React.lazy(() => import('./pages/StreamChatPage'));
const SP500CalculatorPage = React.lazy(() => import('./pages/SP500CalculatorPage'));
const LabPage = React.lazy(() => import('./pages/LabPage'));
const TypeLeePage = React.lazy(() => import('./pages/TypeLeePage'));
const ProjectCasePage = React.lazy(() => import('./pages/ProjectCasePage'));
const NotFoundPage = React.lazy(() => import('./pages/NotFoundPage'));

const savedTheme = window.localStorage.getItem('portfolio-theme');
document.documentElement.setAttribute('data-theme', savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark');

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <React.Suspense fallback={null}>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/word-lee" element={<DailyWordPage />} />
          <Route path="/daily-word" element={<Navigate to="/word-lee" replace />} />
          <Route path="/toepen" element={<ToepenPage />} />
          <Route path="/pesten" element={<PestenPage />} />
          <Route path="/stream" element={<StreamDashboardPage />} />
          <Route path="/stream/chat" element={<StreamChatPage />} />
          <Route path="/sp500-calculator" element={<SP500CalculatorPage />} />
          <Route path="/lab" element={<LabPage />} />
          <Route path="/type-lee" element={<TypeLeePage />} />
          <Route path="/projects/:slug" element={<ProjectCasePage />} />
          <Route path="/nl" element={<App />} />
          <Route path="/nl/word-lee" element={<DailyWordPage />} />
          <Route path="/nl/daily-word" element={<Navigate to="/nl/word-lee" replace />} />
          <Route path="/nl/toepen" element={<ToepenPage />} />
          <Route path="/nl/pesten" element={<PestenPage />} />
          <Route path="/nl/stream" element={<StreamDashboardPage />} />
          <Route path="/nl/stream/chat" element={<StreamChatPage />} />
          <Route path="/nl/sp500-calculator" element={<SP500CalculatorPage />} />
          <Route path="/nl/lab" element={<LabPage />} />
          <Route path="/nl/type-lee" element={<TypeLeePage />} />
          <Route path="/nl/projects/:slug" element={<ProjectCasePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <PolderhopFlight />
      </React.Suspense>
    </BrowserRouter>
  </React.StrictMode>
);
