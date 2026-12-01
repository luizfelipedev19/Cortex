import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NoteEditPage } from './pages/NoteEditPage';
import { NotesListPage } from './pages/NotesListPage';
import { NoteViewPage } from './pages/NoteViewPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { SettingsPage } from './pages/SettingsPage';
import { TracksPage } from './pages/TracksPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="notes" element={<NotesListPage />} />
        <Route path="notes/new" element={<NoteEditPage />} />
        <Route path="notes/:id" element={<NoteViewPage />} />
        <Route path="notes/:id/edit" element={<NoteEditPage />} />
        <Route path="tracks" element={<TracksPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="cards" element={<PlaceholderPage title="Cards" />} />
        <Route path="cards/new" element={<PlaceholderPage title="Novo card" />} />
        <Route path="review" element={<PlaceholderPage title="Revisar" />} />
        <Route path="search" element={<PlaceholderPage title="Buscar" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
