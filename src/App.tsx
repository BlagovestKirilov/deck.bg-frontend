import React from 'react';
import { Route, Routes } from 'react-router-dom';
import RequireService from './components/RequireService';
import BelotGame from './components/belot/BelotGame';
import { useAuthContext } from './context/AuthContext';
import AuthPage from './components/AuthPage';
import GameHub from './components/GameHub';
import SantaseGame from './components/SantaseGame';
import TablaGame from './components/TablaGame';
import ConfirmationSuccess from './components/ConfirmationSuccess';
import ConfirmationInvalid from './components/ConfirmationInvalid';
import ResetPassword from './components/ResetPassword';
import PrivacyPolicy from './components/PrivacyPolicy';
import AccountDeletionInfo from './components/AccountDeletionInfo';
import ConfirmDeletion from './components/ConfirmDeletion';
import DeletionSuccess from './components/DeletionSuccess';
import NotFound from './components/NotFound';
import RulesPage from './components/rules/RulesPage';
import AdminPage from './components/admin/AdminPage';
import { FriendsProvider } from './context/FriendsContext';
import { SiteGate } from './context/SiteStatusContext';
import './index.css';

/**
 * App shell. Fills the viewport, paints the base background, and lets each
 * screen handle its own safe-area padding through the `.screen` class so a
 * scrolling document page can still run under the status bar.
 */
const App: React.FC = () => {
    const { isAuthenticated } = useAuthContext();

    return (
        <div style={shellStyle}>
            {/* Nothing is shown, and nothing asks the server, until it says the
                site may be used. */}
            <SiteGate>
            {/* Friends for every screen: a challenge reaches a player wherever they are. */}
            <FriendsProvider>
            <Routes>
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="/rules" element={<RulesPage />} />
                <Route path="/rules/:game" element={<RulesPage />} />
                <Route path="/delete-account" element={<AccountDeletionInfo />} />
                <Route path="/confirmation-success" element={<ConfirmationSuccess />} />
                <Route path="/invalid" element={<ConfirmationInvalid />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/confirm-deletion" element={<ConfirmDeletion />} />
                <Route path="/deletion-success" element={<DeletionSuccess />} />
                <Route path="/" element={isAuthenticated ? <GameHub /> : <AuthPage />} />
                <Route
                    path="/play/santase"
                    element={
                        isAuthenticated
                            ? <RequireService service="SANTASE"><SantaseGame /></RequireService>
                            : <AuthPage />
                    }
                />
                <Route
                    path="/play/tabla"
                    element={
                        isAuthenticated
                            ? <RequireService service="TABLA"><TablaGame /></RequireService>
                            : <AuthPage />
                    }
                />
                <Route
                    path="/play/belot"
                    element={
                        isAuthenticated
                            ? <RequireService service="BELOT"><BelotGame /></RequireService>
                            : <AuthPage />
                    }
                />
                {/* The server decides who gets in; the page shows its refusal. */}
                <Route path="/admin/*" element={isAuthenticated ? <AdminPage /> : <AuthPage />} />
                <Route path="*" element={<NotFound />} />
            </Routes>
            </FriendsProvider>
            </SiteGate>
        </div>
    );
};

const shellStyle: React.CSSProperties = {
    // Deliberately not position:fixed. A fixed shell keeps its full height when
    // the on-screen keyboard opens, so the focused field ends up behind the
    // keyboard with nothing able to scroll. In normal flow the document can
    // scroll and the browser brings the focused input into view.
    position: 'relative',
    width: '100%',
    minHeight: '100dvh',
    overflowX: 'hidden',
    background: 'var(--bg)',
    fontFamily: 'var(--font-body)',
};

export default App;
