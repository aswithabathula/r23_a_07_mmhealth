import { Component, useEffect, useState } from "react";
import { Layout } from "./components/Layout";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { HistoryPage } from "./pages/HistoryPage";
import { LoginPage } from "./pages/LoginPage";
import { PatientsPage } from "./pages/PatientsPage";
import { NewCasePage } from "./pages/NewCasePage";
import { ResultPage } from "./pages/ResultPage";
import { UsersPage } from "./pages/UsersPage";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="splash-screen">
          <div className="card stack-md form-card-narrow">
            <h2>Something went wrong</h2>
            <p className="page-subtitle">{this.state.message}</p>
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                Reload application
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRouter() {
  const {
    session,
    checking,
    authNotice,
    login,
    register,
    resetPassword,
    logout,
  } = useAuth();
  const [page, setPage] = useState("new-case");
  const [currentCaseId, setCurrentCaseId] = useState(null);

  const [patientId, setPatientId] = useState("");

  useEffect(() => {
    if (!session) setPatientId("");
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (session.role === "admin") {
      setPage("users");
    } else if (page === "users") {
      setPage("new-case");
    }
  }, [session, page]);

  if (checking) {
    return (
      <div className="splash-screen">
        <span className="spinner" />
        <span>Checking session…</span>
      </div>
    );
  }

  if (!session) {
    return (
      <LoginPage
        onLogin={login}
        onRegister={register}
        onResetPassword={resetPassword}
        authNotice={authNotice}
      />
    );
  }

  function handleCaseCreated(caseId) {
    setCurrentCaseId(caseId);
    setPage("result");
  }

  function handleOpenCase(caseId) {
    setCurrentCaseId(caseId);
    setPage("result");
  }

  return (
    <Layout
      session={session}
      activePage={page}
      onNavigate={setPage}
      onSignOut={() => logout("")}
    >
      {session.role === "admin" ? (
        <UsersPage token={session.token} currentUsername={session.username} />
      ) : (
        <>
          {page === "new-case" && (
            <NewCasePage initialPatientId={patientId} token={session.token} onCaseCreated={handleCaseCreated} />
          )}
          {page === "patients" && (
            <PatientsPage
              token={session.token}
              selectedId={patientId}
              onSelect={setPatientId}
              onOpenCase={handleOpenCase}
              onNewCase={() => setPage("new-case")}
            />
          )}
          {page === "result" && (
            <ResultPage
              caseId={currentCaseId}
              token={session.token}
              onGoHistory={() => setPage("history")}
              onGoNewCase={() => setPage("new-case")}
            />
          )}
          {page === "history" && (
            <HistoryPage token={session.token} onOpenCase={handleOpenCase} />
          )}
        </>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
