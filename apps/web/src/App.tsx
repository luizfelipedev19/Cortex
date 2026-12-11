import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { TermsPage } from './pages/TermsPage';

// Telas de dentro do app carregam sob demanda (o Layout tem Suspense); só login, cadastro, início e páginas públicas ficam no pacote inicial.
const AchievementsPage = lazy(() => import('./pages/AchievementsPage').then((m) => ({ default: m.AchievementsPage })));
const CollectionPage = lazy(() => import('./pages/CollectionPage').then((m) => ({ default: m.CollectionPage })));
const CardEditPage = lazy(() => import('./pages/CardEditPage').then((m) => ({ default: m.CardEditPage })));
const CardsListPage = lazy(() => import('./pages/CardsListPage').then((m) => ({ default: m.CardsListPage })));
const DocsPage = lazy(() => import('./pages/DocsPage').then((m) => ({ default: m.DocsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const NoteEditPage = lazy(() => import('./pages/NoteEditPage').then((m) => ({ default: m.NoteEditPage })));
const NotesListPage = lazy(() => import('./pages/NotesListPage').then((m) => ({ default: m.NotesListPage })));
const PlanPage = lazy(() => import('./pages/PlanPage').then((m) => ({ default: m.PlanPage })));
const NoteViewPage = lazy(() => import('./pages/NoteViewPage').then((m) => ({ default: m.NoteViewPage })));
const QuestionEditPage = lazy(() => import('./pages/QuestionEditPage').then((m) => ({ default: m.QuestionEditPage })));
const QuestionPracticePage = lazy(() => import('./pages/QuestionPracticePage').then((m) => ({ default: m.QuestionPracticePage })));
const QuestionsListPage = lazy(() => import('./pages/QuestionsListPage').then((m) => ({ default: m.QuestionsListPage })));
const QuestionsTransferPage = lazy(() => import('./pages/QuestionsTransferPage').then((m) => ({ default: m.QuestionsTransferPage })));
const ReviewPage = lazy(() => import('./pages/ReviewPage').then((m) => ({ default: m.ReviewPage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const SessionPage = lazy(() => import('./pages/SessionPage').then((m) => ({ default: m.SessionPage })));
const AnkiImportPage = lazy(() => import('./pages/AnkiImportPage').then((m) => ({ default: m.AnkiImportPage })));
const FriendsPage = lazy(() => import('./pages/FriendsPage').then((m) => ({ default: m.FriendsPage })));
const ExercisesPage = lazy(() => import('./pages/ExercisesPage').then((m) => ({ default: m.ExercisesPage })));
const RoadmapPage = lazy(() => import('./pages/RoadmapPage').then((m) => ({ default: m.RoadmapPage })));
const TrainPage = lazy(() => import('./pages/TrainPage').then((m) => ({ default: m.TrainPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const TracksPage = lazy(() => import('./pages/TracksPage').then((m) => ({ default: m.TracksPage })));

// Importação (mammoth, pdf.js) e telas de simulado fora do bundle inicial.
const AiExamPage = lazy(() => import('./pages/AiExamPage').then((m) => ({ default: m.AiExamPage })));
const MethodWizardPage = lazy(() => import('./pages/MethodWizardPage').then((m) => ({ default: m.MethodWizardPage })));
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
        <Route path="exams/ai" element={<AiExamPage />} />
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
        <Route path="metodo" element={<MethodWizardPage />} />
        <Route path="session" element={<SessionPage />} />
        <Route path="study" element={<StudySessionsPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="search" element={<SearchPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
