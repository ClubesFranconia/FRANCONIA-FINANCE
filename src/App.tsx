import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { AlertTriangle, FlaskConical } from 'lucide-react';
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
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CLUBS,
  DEFAULT_ORGANIZATION,
  DEMO_AUDIT_LOGS,
  DEMO_BUDGETS,
  DEMO_NOTIFICATIONS,
  DEMO_PERIODS,
  DEMO_TRANSACTIONS,
  DEMO_TRANSFERS,
  DEMO_USERS,
} from './data/demoData';
import {
  generateRecordNumber,
  getPeriodKey,
  getRolePermissions,
} from './lib/accounting';
import { auth, googleAuthProvider, safeId, testConnection } from './lib/firebase';
import {
  bootstrapOrganizationIfNeeded,
  createAtomicTransferInFirestore,
  createBudgetInFirestore,
  createTransactionInFirestore,
  getAttachmentById,
  saveAccountingPeriodInFirestore,
  saveCategoryInFirestore,
  subscribeToFinanceData,
  syncUserAndRole,
  updateOrganizationInFirestore,
  updateOwnUserProfile,
  updateUserRoleInFirestore,
  voidTransactionWithReversalInFirestore,
} from './services/firestoreService';
import type {
  AccountingPeriod,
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
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<UserRoleRecord | null>(null);

  // Domain state (populated from Firestore in Live Mode, or in-memory demoData in Demo Mode)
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
  const [demoAttachments, setDemoAttachments] = useState<AttachmentRecord[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const [filters, setFilters] = useState<DashboardFilters>({
    dateFrom: '',
    dateTo: '',
    month: 'all',
    year: '2026',
    clubId: 'all',
    categoryId: 'all',
  });

  // 1. Validate Firestore connection at boot
  useEffect(() => {
    testConnection();
  }, []);

  // 2. Listen to Firebase Auth state
  useEffect(() => {
    let liveSub: { unsubscribeAll: () => void } | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (liveSub) {
        liveSub.unsubscribeAll();
        liveSub = null;
      }

      if (!fbUser) {
        if (!isDemoMode) {
          setUserRole(null);
        }
        setAuthReady(true);
        return;
      }

      setIsDemoMode(false);
      setAuthLoading(true);
      setAuthError(null);
      try {
        const roleRec = await syncUserAndRole(fbUser);
        setUserRole(roleRec);
        if (roleRec.active) {
          await bootstrapOrganizationIfNeeded(roleRec);
          liveSub = subscribeToFinanceData(roleRec, {
            onOrganization: setOrganization,
            onClubs: setClubs,
            onCategories: setCategories,
            onTransactions: setTransactions,
            onTransfers: setTransfers,
            onBudgets: setBudgets,
            onPeriods: setPeriods,
            onAuditLogs: setAuditLogs,
            onNotifications: setNotifications,
            onUsers: setUsers,
            onError: (err) => setRuntimeError(err.message),
          });
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Error de autenticación.');
      } finally {
        setAuthLoading(false);
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (liveSub) liveSub.unsubscribeAll();
    };
  }, [isDemoMode]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.'
      );
      setAuthLoading(false);
    }
  };

  const handleEnterDemo = () => {
    setAuthError(null);
    setRuntimeError(null);
    setIsDemoMode(true);
    setUserRole(DEMO_USERS[0]);
    setOrganization(DEFAULT_ORGANIZATION);
    setClubs(DEFAULT_CLUBS);
    setCategories(DEFAULT_CATEGORIES);
    setTransactions(DEMO_TRANSACTIONS);
    setTransfers(DEMO_TRANSFERS);
    setBudgets(DEMO_BUDGETS);
    setPeriods(DEMO_PERIODS);
    setAuditLogs(DEMO_AUDIT_LOGS);
    setNotifications(DEMO_NOTIFICATIONS);
    setUsers(DEMO_USERS);
    setActiveSection('dashboard');
  };

  const handleSignOut = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setUserRole(null);
      setTransactions([]);
      setTransfers([]);
      setBudgets([]);
      setAuditLogs([]);
      return;
    }
    await signOut(auth);
  };

  const permissions = useMemo(
    () =>
      userRole
        ? getRolePermissions(userRole.role, userRole.clubId)
        : getRolePermissions('pendiente', 'ministerio-franconia'),
    [userRole]
  );

  // Scoped datasets (extra defense-in-depth in Demo Mode too)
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

  // Action handlers (Demo vs Live Firestore)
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
    notes: string;
    attachment?: { fileName: string; mimeType: string; sizeBytes: number; previewData?: string };
  }) => {
    if (!userRole) return;
    if (isDemoMode) {
      const txId = safeId(payload.type === 'ingreso' ? 'ing' : 'egr');
      const count = transactions.filter((t) => t.type === payload.type && !t.isInternalTransfer).length;
      const recNum = generateRecordNumber(
        payload.type === 'ingreso' ? 'ING' : 'EGR',
        Number(payload.date.slice(0, 4)),
        count
      );
      const nowIso = new Date().toISOString();
      let attachmentId: string | null = null;
      let attachmentName: string | null = null;
      if (payload.attachment) {
        attachmentId = safeId('att');
        attachmentName = payload.attachment.fileName;
        setDemoAttachments((prev) => [
          {
            id: attachmentId!,
            fileName: attachmentName!,
            mimeType: payload.attachment!.mimeType,
            sizeBytes: payload.attachment!.sizeBytes,
            previewData: payload.attachment!.previewData,
            entityType: 'transaction',
            entityId: txId,
            clubId: payload.clubId,
            uploadedByUid: userRole.uid,
            uploadedAt: nowIso,
          },
          ...prev,
        ]);
      }

      const newTx: Transaction = {
        id: txId,
        recordNumber: recNum,
        type: payload.type,
        status: 'confirmado',
        isInternalTransfer: false,
        isReversal: false,
        concept: payload.concept.trim(),
        description: payload.description.trim(),
        amount: payload.amount,
        date: payload.date,
        periodKey: getPeriodKey(payload.date),
        clubId: payload.clubId,
        categoryId: payload.categoryId,
        categoryName: payload.categoryName,
        counterparty: payload.counterparty.trim(),
        paymentMethod: payload.paymentMethod,
        notes: payload.notes.trim(),
        attachmentId,
        attachmentName,
        createdByUid: userRole.uid,
        createdByName: userRole.displayName,
        createdAt: nowIso,
        updatedByUid: userRole.uid,
        updatedByName: userRole.displayName,
        updatedAt: nowIso,
      };
      setTransactions((prev) => [newTx, ...prev]);
      setAuditLogs((prev) => [
        {
          id: safeId('aud'),
          action: payload.type === 'ingreso' ? 'REGISTRO_INGRESO' : 'REGISTRO_EGRESO',
          entityType: 'transaction',
          entityId: txId,
          clubId: payload.clubId,
          summary: `Registro ${recNum}: ${payload.concept.trim()} (RD$ ${payload.amount.toFixed(2)})`,
          afterSummary: `Estado: confirmado · Categoría: ${payload.categoryName}`,
          actorUid: userRole.uid,
          actorName: userRole.displayName,
          actorRole: userRole.role,
          createdAt: nowIso,
        },
        ...prev,
      ]);
      return;
    }

    const existingCount = transactions.filter((t) => t.type === payload.type && !t.isInternalTransfer).length;
    await createTransactionInFirestore({
      ...payload,
      existingCount,
      actor: userRole,
    });
  };

  const handleVoidTransaction = async (tx: Transaction, reason: string) => {
    if (!userRole) return;
    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      const revCount = transactions.filter((t) => t.isReversal).length;
      const revNum = generateRecordNumber('REV', Number(tx.date.slice(0, 4)), revCount);
      const revTx: Transaction = {
        id: safeId('rev'),
        recordNumber: revNum,
        type: tx.type === 'ingreso' ? 'egreso' : 'ingreso',
        status: 'confirmado',
        isInternalTransfer: tx.isInternalTransfer,
        isReversal: true,
        reversedTxId: tx.id,
        concept: `Reverso ${tx.recordNumber}: ${tx.concept}`,
        description: `Ajuste contable por anulación. Motivo: ${reason}`,
        amount: tx.amount,
        date: nowIso.slice(0, 10),
        periodKey: getPeriodKey(nowIso.slice(0, 10)),
        clubId: tx.clubId,
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        counterparty: tx.counterparty,
        paymentMethod: tx.paymentMethod,
        notes: `Reverso auditable de ${tx.recordNumber}`,
        createdByUid: userRole.uid,
        createdByName: userRole.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setTransactions((prev) => [
        revTx,
        ...prev.map((item) =>
          item.id === tx.id
            ? {
                ...item,
                status: 'anulado' as const,
                notes: `${item.notes ? `${item.notes} | ` : ''}ANULADO: ${reason}`,
                updatedByUid: userRole.uid,
                updatedByName: userRole.displayName,
                updatedAt: nowIso,
              }
            : item
        ),
      ]);
      setAuditLogs((prev) => [
        {
          id: safeId('aud'),
          action: 'ANULACION_REVERSO',
          entityType: 'transaction',
          entityId: tx.id,
          clubId: tx.clubId,
          summary: `Anulación de ${tx.recordNumber} y reverso ${revNum} (${reason})`,
          beforeSummary: `Estado: confirmado · RD$ ${tx.amount.toFixed(2)}`,
          afterSummary: `Estado: anulado · Reverso: ${revNum}`,
          actorUid: userRole.uid,
          actorName: userRole.displayName,
          actorRole: userRole.role,
          createdAt: nowIso,
        },
        ...prev,
      ]);
      return;
    }

    const existingCount = transactions.filter((t) => t.isReversal).length;
    await voidTransactionWithReversalInFirestore({
      tx,
      reason,
      existingCount,
      actor: userRole,
    });
  };

  const handleCreateTransfer = async (payload: {
    fromClubId: string;
    fromClubName: string;
    toClubId: string;
    toClubName: string;
    amount: number;
    date: string;
    description: string;
  }) => {
    if (!userRole) return;
    if (isDemoMode) {
      const trfId = safeId('trf');
      const outId = safeId('txout');
      const inId = safeId('txin');
      const nowIso = new Date().toISOString();
      const trfCode = generateRecordNumber('TRF', Number(payload.date.slice(0, 4)), transfers.length);
      const periodKey = getPeriodKey(payload.date);

      const outTx: Transaction = {
        id: outId,
        recordNumber: `${trfCode}-OUT`,
        type: 'egreso',
        status: 'confirmado',
        isInternalTransfer: true,
        transferId: trfId,
        isReversal: false,
        concept: `Transferencia enviada a ${payload.toClubName}`,
        description: payload.description,
        amount: payload.amount,
        date: payload.date,
        periodKey,
        clubId: payload.fromClubId,
        categoryId: 'egr-administracion',
        categoryName: 'Transferencia interna',
        counterparty: payload.toClubName,
        paymentMethod: 'transferencia',
        createdByUid: userRole.uid,
        createdByName: userRole.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const inTx: Transaction = {
        id: inId,
        recordNumber: `${trfCode}-IN`,
        type: 'ingreso',
        status: 'confirmado',
        isInternalTransfer: true,
        transferId: trfId,
        isReversal: false,
        concept: `Transferencia recibida de ${payload.fromClubName}`,
        description: payload.description,
        amount: payload.amount,
        date: payload.date,
        periodKey,
        clubId: payload.toClubId,
        categoryId: 'ing-otros',
        categoryName: 'Transferencia interna',
        counterparty: payload.fromClubName,
        paymentMethod: 'transferencia',
        createdByUid: userRole.uid,
        createdByName: userRole.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setTransactions((prev) => [inTx, outTx, ...prev]);
      setTransfers((prev) => [
        {
          id: trfId,
          transferCode: trfCode,
          fromClubId: payload.fromClubId,
          toClubId: payload.toClubId,
          amount: payload.amount,
          date: payload.date,
          periodKey,
          description: payload.description,
          status: 'confirmado',
          outboundTxId: outId,
          inboundTxId: inId,
          createdByUid: userRole.uid,
          createdByName: userRole.displayName,
          createdAt: nowIso,
        },
        ...prev,
      ]);
      setAuditLogs((prev) => [
        {
          id: safeId('aud'),
          action: 'TRANSFERENCIA_INTERNA',
          entityType: 'transfer',
          entityId: trfId,
          clubId: payload.fromClubId,
          summary: `Transferencia ${trfCode} de ${payload.fromClubName} a ${payload.toClubName} por RD$ ${payload.amount.toFixed(2)}`,
          actorUid: userRole.uid,
          actorName: userRole.displayName,
          actorRole: userRole.role,
          createdAt: nowIso,
        },
        ...prev,
      ]);
      return;
    }

    await createAtomicTransferInFirestore({
      ...payload,
      existingTransfersCount: transfers.length,
      actor: userRole,
    });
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
    if (!userRole) return;
    if (isDemoMode) {
      const budgetId = safeId('bud');
      const nowIso = new Date().toISOString();
      setBudgets((prev) => [
        {
          id: budgetId,
          name: payload.name,
          scopeType: payload.scopeType,
          clubId: payload.clubId,
          fiscalYear: payload.fiscalYear,
          allocatedAmount: payload.allocatedAmount,
          notes: payload.notes,
          status: 'activo',
          createdByUid: userRole.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
          items: payload.items.map((it) => ({
            id: safeId('bi'),
            budgetId,
            ...it,
          })),
        },
        ...prev,
      ]);
      return;
    }
    await createBudgetInFirestore({ ...payload, actor: userRole });
  };

  const handleUpdateUserRole = async (
    target: UserRoleRecord,
    role: RoleType,
    clubId: string,
    active: boolean
  ) => {
    if (!userRole) return;
    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, role, clubId, active, updatedAt: nowIso } : u
        )
      );
      if (target.uid === userRole.uid) {
        setUserRole({ ...userRole, role, clubId, active, updatedAt: nowIso });
      }
      return;
    }
    await updateUserRoleInFirestore({ target, role, clubId, active, actor: userRole });
  };

  const handleSwitchDemoRole = (role: RoleType, clubId: string) => {
    const matched = users.find((u) => u.role === role && u.clubId === clubId);
    if (matched) setUserRole(matched);
  };

  const handleSaveCategory = async (cat: TransactionCategory) => {
    if (!userRole) return;
    if (isDemoMode) {
      setCategories((prev) => {
        const exists = prev.some((c) => c.id === cat.id);
        return exists ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
      });
      return;
    }
    await saveCategoryInFirestore(cat, userRole);
  };

  const handleSavePeriod = async (period: AccountingPeriod) => {
    if (!userRole) return;
    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      const updated: AccountingPeriod = {
        ...period,
        ...(period.status === 'cerrado'
          ? { closedByUid: userRole.uid, closedByName: userRole.displayName, closedAt: nowIso }
          : {}),
      };
      setPeriods((prev) => {
        const exists = prev.some((p) => p.id === period.id);
        return exists ? prev.map((p) => (p.id === period.id ? updated : p)) : [updated, ...prev];
      });
      return;
    }
    await saveAccountingPeriodInFirestore(period, userRole);
  };

  const handleUpdateOrganization = async (org: Organization) => {
    if (!userRole) return;
    if (isDemoMode) {
      setOrganization({ ...org, updatedAt: new Date().toISOString() });
      return;
    }
    await updateOrganizationInFirestore(org, userRole);
  };

  const handleUpdateOwnProfile = async (displayName: string, phone: string) => {
    if (!userRole) return;
    if (isDemoMode) {
      setUserRole({ ...userRole, displayName });
      return;
    }
    await updateOwnUserProfile(userRole.uid, displayName, phone);
    setUserRole({ ...userRole, displayName });
  };

  const handleFetchAttachment = async (attachmentId: string): Promise<AttachmentRecord | null> => {
    if (isDemoMode) {
      return demoAttachments.find((a) => a.id === attachmentId) || null;
    }
    return getAttachmentById(attachmentId);
  };

  const handleExportBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: isDemoMode ? 'demo_ficticio' : 'produccion',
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
      <div className="min-h-screen bg-[#FAF8F8] flex items-center justify-center">
        <p className="text-sm font-medium text-slate-600">Cargando sistema contable...</p>
      </div>
    );
  }

  if (!userRole) {
    return (
      <LoginView
        onGoogleLogin={handleGoogleLogin}
        onEnterDemo={handleEnterDemo}
        loading={authLoading}
        authError={authError}
      />
    );
  }

  if (!userRole.active || userRole.role === 'pendiente') {
    return (
      <div className="min-h-screen bg-[#FAF8F8] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <h1 className="text-lg font-semibold text-slate-900 mb-2">
            Cuenta pendiente de asignación
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed mb-6">
            Su cuenta <strong>{userRole.email}</strong> ha sido registrada correctamente, pero un Administrador general debe asignarle su rol y club autorizado en FRANCONIA FINANCE.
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
    <div className="min-h-screen bg-[#FAF8F8] flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        permissions={permissions}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isDemoMode={isDemoMode}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          userRole={userRole}
          isDemoMode={isDemoMode}
          globalSearch={globalSearch}
          onGlobalSearchChange={setGlobalSearch}
          searchResults={globalSearchResults}
          onSelectSearchResult={(tx) => {
            setActiveSection(tx.type === 'ingreso' ? 'ingresos' : 'egresos');
          }}
          notifications={notifications}
          onSignOut={handleSignOut}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {isDemoMode && (
          <div className="bg-amber-50/90 border-b border-[#E59F25]/40 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#431019]">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#5B1823] shrink-0" />
              <span>
                <strong>Datos ficticios de demostración:</strong> Esta vista utiliza registros de ejemplo aislados en memoria.
              </span>
            </div>
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="font-semibold text-[#5B1823] underline hover:text-[#431019] cursor-pointer"
            >
              Conectar con cuenta Google real
            </button>
          </div>
        )}

        {runtimeError && (
          <div role="alert" className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs text-red-800">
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
              isDemoMode={isDemoMode}
              onUpdateUserRole={handleUpdateUserRole}
              onSwitchDemoRole={isDemoMode ? handleSwitchDemoRole : undefined}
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
