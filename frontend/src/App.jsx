import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { RequireAuth, useAuth } from "./auth.jsx";
import { usePageMeta } from "./usePageMeta.js";
import Header from "./components/Header.jsx";
import DeactivatedNotice from "./components/DeactivatedNotice.jsx";
import HealthBanner from "./components/HealthBanner.jsx";
import { Loading, Skeleton } from "./components/Status.jsx";
import { LanguageProvider } from "./i18n/LanguageProvider.jsx";
import { t } from "./i18n/index.js";
// Loaded straight away: where new visitors arrive (landing, sign in, sign up).
import { LoginPage, SignupPage } from "./pages/AuthPages.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

// Everything else is downloaded only when you go there ("code splitting"). A first-time
// visitor on the landing page no longer downloads the dashboard, the charts, the issue
// pages or the map library (Leaflet) that they haven't asked for.
const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx"));
const PropertiesPage = lazy(() => import("./pages/PropertiesPage.jsx"));
const AddPropertyPage = lazy(() => import("./pages/PropertiesPage.jsx").then((m) => ({ default: m.AddPropertyPage })));
const EditPropertyPage = lazy(() => import("./pages/PropertiesPage.jsx").then((m) => ({ default: m.EditPropertyPage })));
const JoinPropertyPage = lazy(() => import("./pages/PropertiesPage.jsx").then((m) => ({ default: m.JoinPropertyPage })));
const PropertyDetailPage = lazy(() => import("./pages/PropertyDetailPage.jsx"));
const IssuesPage = lazy(() => import("./pages/IssuesPage.jsx"));
const NewIssuePage = lazy(() => import("./pages/NewIssuePage.jsx"));
const IssueDetailPage = lazy(() => import("./pages/IssueDetailPage.jsx"));
const TeamPage = lazy(() => import("./pages/TeamPage.jsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.jsx"));

const authed = (element, role) => <RequireAuth role={role}>{element}</RequireAuth>;

/** "/" is the landing page for visitors and the dashboard once you're signed in. */
function Home() {
  const { user, status } = useAuth();
  if (status === "checking") return <Loading />;
  return user ? <DashboardPage /> : <LandingPage />;
}

/** The app in the chosen language (roadmap phase 5): see i18n/LanguageProvider.jsx. */
export default function App() {
  return (
    <LanguageProvider>
      <Shell />
    </LanguageProvider>
  );
}

function Shell() {
  const { user } = useAuth();
  usePageMeta(Boolean(user));
  return (
    <>
      <Header />
      <HealthBanner />
      <main className="container">
        {!user && <DeactivatedNotice />}
        {/* While a page's code downloads (usually a fraction of a second), show placeholders. */}
        <Suspense fallback={<Skeleton variant="list" label={t("common.loadingPage")} />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/" element={<Home />} />
            <Route path="/properties" element={authed(<PropertiesPage />)} />
            <Route path="/properties/new" element={authed(<AddPropertyPage />, "landlord")} />
            <Route path="/properties/:id/edit" element={authed(<EditPropertyPage />, "landlord")} />
            <Route path="/properties/:id" element={authed(<PropertyDetailPage />)} />
            <Route path="/join" element={authed(<JoinPropertyPage />, "tenant")} />
            <Route path="/issues" element={authed(<IssuesPage />)} />
            <Route path="/issues/new" element={authed(<NewIssuePage />, "tenant")} />
            <Route path="/issues/:id" element={authed(<IssueDetailPage />)} />
            <Route path="/team" element={authed(<TeamPage />)} />
            <Route path="/profile" element={authed(<ProfilePage />)} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}
