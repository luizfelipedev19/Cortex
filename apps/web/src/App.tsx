import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { AchievementsPage } from './pages/AchievementsPage';
import { CollectionPage } from './pages/CollectionPage';
import { CardEditPage } from './pages/CardEditPage';
import { CardsListPage } from './pages/CardsListPage';
import { DocsPage } from './pages/DocsPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProfilePage } from './pages/ProfilePage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { NoteEditPage } from './pages/NoteEditPage';
import { NotesListPage } from './pages/NotesListPage';
import { PlanPage } from './pages/PlanPage';
import { NoteViewPage } from './pages/NoteViewPage';
import { QuestionEditPage } from './pages/QuestionEditPage';
import { QuestionPracticePage } from './pages/QuestionPracticePage';
import { QuestionsListPage } from './pages/QuestionsListPage';
import { QuestionsTransferPage } from './pages/QuestionsTransferPage';
import { ReviewPage } from './pages/ReviewPage';
import { SearchPage } from './pages/SearchPage';
import { SessionPage } from './pages/SessionPage';
import { AnkiImportPage } from './pages/AnkiImportPage';
import { FriendsPage } from './pages/FriendsPage';
import { ExercisesPage } from './pages/ExercisesPage';
import { RoadmapPage } from './pages/RoadmapPage';
import { TermsPage } from './pages/TermsPage';
import { TrainPage } from './pages/TrainPage';
import { SettingsPage } from './pages/SettingsPage';
import { TracksPage } from './pages/TracksPage';

// Importação (mammoth, pdf.js) e telas de simulado fora do bundle inicial.
const DocsImportPage = lazy(() =>
  import('./pages/DocsImportPage').then((m) => ({ default: m.DocsImportPage })),
);
const ExamNewPage = lazy(() => import('./pages/ExamNewPage').then((m) => ({ default: m.ExamNewPage })));
const ExamResultPage = lazy(() =>
  import('./pages/ExamResultPage').then((m) => ({ default: m.ExamResultPage })),
);
const ExamRunPage = lazy(() => import('./pages/ExamRunPage').then((m) => ({ default: m.ExamRunPage })));
const ExamsListPage = lazy(() =>
  import('./pages/ExamsListPage').then((m) => ({ default: m.ExamsListPage })),
);
const ProgressPage = lazy(() => import('./pages/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const StudySessionsPage = lazy(() =>
  import('./pages/StudySessionsPage').then((m) => ({ default: m.StudySessionsPage })),
);

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/privacidade" element={<PrivacyPage />} />
      <Route path="/termos" element={<TermsPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="docs" element={<DocsPage />} />
        <Route path="docs/import" element={<DocsImportPage />} />
        <Route path="docs/:id" element={<DocsPage />} />
        <Route path="notes" element={<NotesListPage />} />
        <Route path="notes/new" element={<NoteEditPage />} />
        <Route path="notes/:id" element={<NoteViewPage />} />
        <Route path="notes/:id/edit" element={<NoteEditPage />} />
        <Route path="tracks" element={<TracksPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="cards" element={<CardsListPage />} />
        <Route path="cards/import" element={<AnkiImportPage />} />
        <Route path="cards/new" element={<CardEditPage />} />
        <Route path="cards/:id" element={<CardEditPage />} />
        <Route path="cards/:id/edit" element={<CardEditPage />} />
        <Route path="questions" element={<QuestionsListPage />} />
        <Route path="questions/new" element={<QuestionEditPage />} />
        <Route path="questions/transfer" element={<QuestionsTransferPage />} />
        <Route path="questions/:id/edit" element={<QuestionEditPage />} />
        <Route path="questions/:id/practice" element={<QuestionPracticePage />} />
        <Route path="exams" element={<ExamsListPage />} />
        <Route path="exams/new" element={<ExamNewPage />} />
        <Route path="exams/:id" element={<ExamRunPage />} />
        <Route path="exams/:id/result" element={<ExamResultPage />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="friends" element={<FriendsPage />} />
        <Route path="achievements" element={<AchievementsPage />} />
        <Route path="collection" element={<CollectionPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="plan" element={<PlanPage />} />
        <Route path="train" element={<TrainPage />} />
        <Route path="exercises" element={<ExercisesPage />} />
        <Route path="roadmap" element={<RoadmapPage />} />
        <Route path="session" element={<SessionPage />} />
        <Route path="study" element={<StudySessionsPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="search" element={<SearchPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
