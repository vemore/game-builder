import { Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { HomePage } from './pages/HomePage';
import { PlayPage } from './pages/PlayPage';
import { StatusPage } from './pages/StatusPage';
import { StudioPage } from './pages/StudioPage';

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/studio/:id" element={<StudioPage />} />
          <Route path="/play/:id" element={<PlayPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </ErrorBoundary>
  );
}
