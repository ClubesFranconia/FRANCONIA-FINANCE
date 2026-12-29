import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AuditView } from './components/AuditView';
import { BudgetsView } from './components/BudgetsView';
import { ClubsView } from './components/ClubsView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TransactionsView } from './components/TransactionsView';
import { TransfersView } from './components/TransfersView';
import { UsersView } from './components/UsersView';
import { getRolePermissions } from './lib/accounting';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CLUBS,
  DEFAULT_ORGANIZATION,
} from './lib/defaults';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import {
  createBudgetApi,
  createTransactionApi,
  createTransferApi,
  createUserApi,
  fetchAttachmentApi,
  fetchAuthStatus,
  fetchFinanceState,
  loginWithUsername,
  logoutSession,
  saveCategoryApi,
  savePeriodApi,
  setupInitialAdmin,
  updateBudgetApi,
  updateOrganizationApi,
  updateProfileApi,
  updateUserApi,
  voidTransactionApi,
  type AuthStatusResponse,
} from './services/apiService';
import type {
  AccountingPeriod,
  AccountType,
  AppNotification,
  AttachmentRecord,
  AuditLog,
  Budget,
  BudgetScope,
  Club,
  DashboardFilters,
  NavSection,
  Organization,
  PaymentMethod,
  RoleType,
  Transaction,
  TransactionCategory,
  TransactionType,
  Transfer,
  UserRoleRecord,
} from './types/finance';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>({
    needsAdminSetup: false,
    hasEnvAdminPassword: false,
    defaultAdminUsername: 'franconia',
    isEphemeralVercel: false,
  });
  // Bearer session token stays strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<UserRoleRecord | null>(null);

  // Domain state populated from the SQL API
  const [organization, setOrganization] = useState<Organization>(DEFAULT_ORGANIZATION);
  const [clubs, setClubs] = useState<Club[]>(DEFAULT_CLUBS);
  const [categories, setCategories] = useState<TransactionCategory[]>(DEFAULT_CATEGORIES);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [users, setUsers] = useState<UserRoleRecord[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [filters, setFilters] = useState<DashboardFilters>({
    dateFrom: '',
    dateTo: '',
    month: 'all',
    year: '2026',
    clubId: 'all',
    categoryId: 'all',
    accountType: 'all',
  });

  const loadAuthStatus = useCallback(async () => {
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'No se pudo conectar con el servidor.'
      );
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const refreshLiveState = useCallback(async (token: string) => {
    setRuntimeError(null);
    const data = await fetchFinanceState(token);
    setOrganization(data.organization);
    setClubs(data.clubs);
    setCategories(data.categories);
    setTransactions(data.transactions);
    setTransfers(data.transfers);
    setBudgets(data.budgets);
    setPeriods(data.periods);
    setAuditLogs(data.auditLogs);
    setNotifications(data.notifications);
    setUsers(data.users);
  }, []);

  const handleUsernameLogin = async (username: string, password: string) => {
    setAuthError(null);
    setRuntimeError(null);
    setAuthLoading(true);
    try {
      const res = await loginWithUsername({ username, password });
      setAuthToken(res.token);
      setUserRole(res.user);
      await refreshLiveState(res.token);
      setActiveSection('dashboard');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSetupAdmin = async (
    username: string,
    displayName: string,
    password: string
  ) => {
    setAuthError(null);
    setRuntimeError(null);
    setAuthLoading(true);
    try {
      const res = await setupInitialAdmin({ username, displayName, password });
      setAuthToken(res.token);
      setUserRole(res.user);
      setAuthStatus((prev) => ({ ...prev, needsAdminSetup: false }));
      await refreshLiveState(res.token);
      setActiveSection('dashboard');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'No se pudo crear el administrador inicial.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    const currentToken = authToken;
    setAuthToken(null);
    setUserRole(null);
    setTransactions([]);
    setTransfers([]);
    setBudgets([]);
    setPeriods([]);
    setAuditLogs([]);
    setNotifications([]);
    setUsers([]);
    setRuntimeError(null);
    setAuthError(null);
    if (currentToken) {
      await logoutSession(currentToken).catch(() => undefined);
    }
    await loadAuthStatus();
  };

  const permissions = useMemo(
    () =>
      userRole
        ? getRolePermissions(userRole.role, userRole.clubId)
        : getRolePermissions('pendiente', 'ministerio-franconia'),
    [userRole]
  );

  const visibleTransactions = useMemo(() => {
    if (permissions.canViewAllClubs) return transactions;
    return transactions.filter((t) => t.clubId === permissions.assignedClubId);
  }, [transactions, permissions]);

  const visibleTransfers = useMemo(() => {
    if (permissions.canViewAllClubs) return transfers;
    return transfers.filter(
      (t) => t.fromClubId === permissions.assignedClubId || t.toClubId === permissions.assignedClubId
    );
  }, [transfers, permissions]);

  const visibleBudgets = useMemo(() => {
    if (permissions.canViewAllClubs) return budgets;
    return budgets.filter((b) => b.clubId === permissions.assignedClubId);
  }, [budgets, permissions]);

  const visibleAuditLogs = useMemo(() => {
    if (permissions.canViewAllClubs) return auditLogs;
    return auditLogs.filter((l) => l.clubId === permissions.assignedClubId);
  }, [auditLogs, permissions]);

  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return visibleTransactions.filter((t) =>
      `${t.recordNumber} ${t.concept} ${t.counterparty} ${t.categoryName}`.toLowerCase().includes(q)
    );
  }, [globalSearch, visibleTransactions]);

  const handleCreateTransaction = async (payload: {
    type: TransactionType;
    concept: string;
    description: string;
    amount: number;
    date: string;
    clubId: string;
    categoryId: string;
    categoryName: string;
    counterparty: string;
    paymentMethod: PaymentMethod;
    accountType?: AccountType;
    notes: string;
    allowClosedPeriodOverride?: boolean;
    attachment?: { fileName: string; mimeType: string; sizeBytes: number; previewData?: string };
  }) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await createTransactionApi(authToken, payload);
    await refreshLiveState(authToken);
  };

  const handleVoidTransaction = async (tx: Transaction, reason: string) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await voidTransactionApi(authToken, tx.id, reason);
    await refreshLiveState(authToken);
  };

  const handleCreateTransfer = async (payload: {
    fromClubId: string;
    fromClubName: string;
    toClubId: string;
    toClubName: string;
    fromAccountType?: AccountType;
    toAccountType?: AccountType;
    amount: number;
    date: string;
    description: string;
  }) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await createTransferApi(authToken, {
      fromClubId: payload.fromClubId,
      toClubId: payload.toClubId,
      fromAccountType: payload.fromAccountType,
      toAccountType: payload.toAccountType,
      amount: payload.amount,
      date: payload.date,
      description: payload.description,
    });
    await refreshLiveState(authToken);
  };

  const handleCreateBudget = async (payload: {
    name: string;
    scopeType: BudgetScope;
    clubId: string;
    fiscalYear: number;
    allocatedAmount: number;
    notes: string;
    items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
  }) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await createBudgetApi(authToken, payload);
    await refreshLiveState(authToken);
  };

  const handleUpdateBudget = async (
    budgetId: string,
    payload: {
      name: string;
      scopeType: BudgetScope;
      clubId: string;
      fiscalYear: number;
      allocatedAmount: number;
      notes: string;
      status: 'activo' | 'cerrado';
      items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
    }
  ) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await updateBudgetApi(authToken, budgetId, payload);
    await refreshLiveState(authToken);
  };

  const handleCreateUser = async (payload: {
    username: string;
    displayName: string;
    role: RoleType;
    clubId: string;
    password: string;
    active: boolean;
  }) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await createUserApi(authToken, payload);
    await refreshLiveState(authToken);
  };

  const handleUpdateUserRole = async (
    target: UserRoleRecord,
    role: RoleType,
    clubId: string,
    active: boolean,
    newPassword?: string
  ) => {
    if (!userRole || !authToken) throw new Error('Sesión expirada.');
    await updateUserApi(authToken, target.uid, {
      role,
      clubId,
      active,
      newPassword,
    });
    await refreshLiveState(authToken);
    if (target.uid === userRole.uid) {
      setUserRole({ ...userRole, role, clubId, active, updatedAt: new Date().toISOString() });
    }
  };

  const handleSaveCategory = async (cat: TransactionCategory) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await saveCategoryApi(authToken, cat);
    await refreshLiveState(authToken);
  };

  const handleSavePeriod = async (period: AccountingPeriod) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await savePeriodApi(authToken, period);
    await refreshLiveState(authToken);
  };

  const handleUpdateOrganization = async (org: Organization) => {
    if (!authToken) throw new Error('Sesión expirada.');
    await updateOrganizationApi(authToken, org);
    await refreshLiveState(authToken);
  };

  const handleUpdateOwnProfile = async (displayName: string, phone: string) => {
    if (!userRole || !authToken) throw new Error('Sesión expirada.');
    await updateProfileApi(authToken, { displayName, phone });
    setUserRole({ ...userRole, displayName, phone });
    await refreshLiveState(authToken);
  };

  const handleFetchAttachment = async (attachmentId: string): Promise<AttachmentRecord | null> => {
    if (!authToken) return null;
    return fetchAttachmentApi(authToken, attachmentId);
  };

  const handleExportBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: 'produccion',
      organization,
      clubs,
      categories,
      transactions: visibleTransactions,
      transfers: visibleTransfers,
      budgets: visibleBudgets,
      periods,
      auditLogs: visibleAuditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `franconia_finance_respaldo_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F8] dark:bg-slate-950 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Cargando sistema contable...
        </p>
      </div>
    );
  }

  if (!userRole) {
    return (
      <LoginView
        needsAdminSetup={authStatus.needsAdminSetup}
        defaultAdminUsername={authStatus.defaultAdminUsername}
        isEphemeralVercel={authStatus.isEphemeralVercel}
        onUsernameLogin={handleUsernameLogin}
        onSetupAdmin={handleSetupAdmin}
        loading={authLoading}
        authError={authError}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!userRole.active || userRole.role === 'pendiente') {
    return (
      <div className="min-h-screen bg-[#FAF8F8] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Cuenta pendiente de asignación
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            Su cuenta <strong>@{userRole.username || userRole.email.split('@')[0]}</strong> ha sido registrada correctamente, pero un Administrador general debe asignarle su rol y club autorizado en FRANCONIA FINANCE.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F8] dark:bg-slate-950 flex transition-colors">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        permissions={permissions}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          userRole={userRole}
          globalSearch={globalSearch}
          onGlobalSearchChange={setGlobalSearch}
          searchResults={globalSearchResults}
          onSelectSearchResult={(tx) => {
            setActiveSection(tx.type === 'ingreso' ? 'ingresos' : 'egresos');
          }}
          notifications={notifications}
          onSignOut={handleSignOut}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        {runtimeError && (
          <div role="alert" className="bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs text-red-800 dark:text-red-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{runtimeError}</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              clubs={clubs}
              categories={categories}
              transactions={visibleTransactions}
              filters={filters}
              onFiltersChange={setFilters}
              permissions={permissions}
              isDark={theme === 'dark'}
              onNavigateClub={(clubId) => {
                setFilters((prev) => ({ ...prev, clubId }));
              }}
            />
          )}

          {activeSection === 'ingresos' && (
            <TransactionsView
              mode="ingreso"
              clubs={clubs}
              categories={categories}
              transactions={visibleTransactions}
              periods={periods}
              permissions={permissions}
              onCreateTransaction={handleCreateTransaction}
              onVoidTransaction={handleVoidTransaction}
              onFetchAttachment={handleFetchAttachment}
            />
          )}

          {activeSection === 'egresos' && (
            <TransactionsView
              mode="egreso"
              clubs={clubs}
              categories={categories}
              transactions={visibleTransactions}
              periods={periods}
              permissions={permissions}
              onCreateTransaction={handleCreateTransaction}
              onVoidTransaction={handleVoidTransaction}
              onFetchAttachment={handleFetchAttachment}
            />
          )}

          {activeSection === 'transferencias' && (
            <TransfersView
              clubs={clubs}
              transfers={visibleTransfers}
              periods={periods}
              permissions={permissions}
              onCreateTransfer={handleCreateTransfer}
            />
          )}

          {activeSection === 'presupuestos' && (
            <BudgetsView
              clubs={clubs}
              categories={categories}
              budgets={visibleBudgets}
              transactions={visibleTransactions}
              permissions={permissions}
              onCreateBudget={handleCreateBudget}
              onUpdateBudget={handleUpdateBudget}
            />
          )}

          {activeSection === 'informes' && (
            <ReportsView
              organization={organization}
              clubs={clubs}
              categories={categories}
              transactions={visibleTransactions}
              transfers={visibleTransfers}
              budgets={visibleBudgets}
              userRole={userRole}
              permissions={permissions}
            />
          )}

          {activeSection === 'clubes' && (
            <ClubsView
              clubs={clubs}
              transactions={visibleTransactions}
              permissions={permissions}
              onInspectClubInDashboard={(clubId) => {
                setFilters((prev) => ({ ...prev, clubId }));
                setActiveSection('dashboard');
              }}
            />
          )}

          {activeSection === 'usuarios' && (
            <UsersView
              users={users}
              clubs={clubs}
              currentUser={userRole}
              permissions={permissions}
              onCreateUser={handleCreateUser}
              onUpdateUserRole={handleUpdateUserRole}
            />
          )}

          {activeSection === 'auditoria' && (
            <AuditView auditLogs={visibleAuditLogs} clubs={clubs} />
          )}

          {activeSection === 'configuracion' && (
            <SettingsView
              organization={organization}
              categories={categories}
              periods={periods}
              userRole={userRole}
              permissions={permissions}
              onUpdateOrganization={handleUpdateOrganization}
              onSaveCategory={handleSaveCategory}
              onSavePeriod={handleSavePeriod}
              onUpdateOwnProfile={handleUpdateOwnProfile}
              onExportBackupJson={handleExportBackupJson}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
