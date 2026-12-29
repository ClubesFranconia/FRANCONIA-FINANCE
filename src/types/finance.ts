export type RoleType =
  | 'admin_general'
  | 'tesorero_general'
  | 'director_club'
  | 'tesorero_club'
  | 'pendiente';

export type ClubType =
  | 'ministerio'
  | 'aventureros'
  | 'conquistadores'
  | 'guias_mayores';

export type PaymentMethod = 'efectivo' | 'transferencia' | 'deposito' | 'otro';

export type AccountType = 'caja_general' | 'caja_chica';

export type TransactionType = 'ingreso' | 'egreso';

export type TransactionStatus = 'confirmado' | 'anulado';

export type BudgetScope = 'club' | 'actividad' | 'campamento' | 'camporee' | 'anual';

export type NavSection =
  | 'dashboard'
  | 'ingresos'
  | 'egresos'
  | 'transferencias'
  | 'presupuestos'
  | 'informes'
  | 'clubes'
  | 'usuarios'
  | 'auditoria'
  | 'configuracion';

export interface Organization {
  id: string;
  name: string;
  churchName: string;
  association: string;
  currency: 'DOP';
  timezone: string;
  fiscalYear: number;
  updatedAt?: string;
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  type: ClubType;
  isParentEntity: boolean;
  directorName?: string;
  treasurerName?: string;
  active: boolean;
}

export interface UserProfile {
  uid: string;
  username?: string;
  email: string;
  displayName: string;
  phone?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserRoleRecord {
  uid: string;
  username?: string;
  email: string;
  displayName: string;
  phone?: string;
  role: RoleType;
  clubId: string;
  active: boolean;
  assignedByUid: string;
  updatedAt: string;
}

export interface TransactionCategory {
  id: string;
  name: string;
  type: TransactionType;
  description?: string;
  active: boolean;
}

export interface Transaction {
  id: string;
  recordNumber: string;
  type: TransactionType;
  status: TransactionStatus;
  isInternalTransfer: boolean;
  transferId?: string | null;
  isReversal: boolean;
  reversedTxId?: string | null;
  concept: string;
  description?: string;
  amount: number;
  date: string; // YYYY-MM-DD
  periodKey: string; // YYYY-MM
  clubId: string;
  categoryId: string;
  categoryName: string;
  counterparty: string;
  paymentMethod: PaymentMethod;
  accountType?: AccountType;
  notes?: string;
  attachmentId?: string | null;
  attachmentName?: string | null;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt: string;
}

export interface Transfer {
  id: string;
  transferCode: string;
  fromClubId: string;
  toClubId: string;
  fromAccountType?: AccountType;
  toAccountType?: AccountType;
  amount: number;
  date: string; // YYYY-MM-DD
  periodKey: string; // YYYY-MM
  description: string;
  status: TransactionStatus;
  outboundTxId: string;
  inboundTxId: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
}

export interface BudgetItem {
  id: string;
  budgetId: string;
  categoryId: string;
  categoryName: string;
  description: string;
  allocatedAmount: number;
}

export interface Budget {
  id: string;
  name: string;
  scopeType: BudgetScope;
  clubId: string;
  fiscalYear: number;
  allocatedAmount: number;
  notes?: string;
  status: 'activo' | 'cerrado';
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  items?: BudgetItem[];
}

export interface AttachmentRecord {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewData?: string;
  entityType: 'transaction' | 'transfer';
  entityId: string;
  clubId: string;
  uploadedByUid: string;
  uploadedAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  clubId: string;
  summary: string;
  beforeSummary?: string;
  afterSummary?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface AccountingPeriod {
  id: string;
  periodKey: string; // YYYY-MM or YYYY
  periodType: 'mensual' | 'anual';
  year: number;
  month?: number;
  status: 'abierto' | 'cerrado';
  notes?: string;
  closedByUid?: string;
  closedByName?: string;
  closedAt?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'alert';
  clubId: string;
  createdByUid: string;
  createdAt: string;
}

export interface DashboardFilters {
  dateFrom: string;
  dateTo: string;
  month: string; // 'all' or '01'..'12'
  year: string; // 'all' or '2026'
  clubId: string; // 'all' or clubId
  categoryId: string; // 'all' or categoryId
  accountType?: 'all' | AccountType;
}

export interface RolePermissions {
  canViewAllClubs: boolean;
  canCreateTransaction: boolean;
  canVoidTransaction: boolean;
  canCreateTransfer: boolean;
  canTransferBetweenClubs: boolean;
  canManageBudgets: boolean;
  canManageUsers: boolean;
  canManageCategories: boolean;
  canClosePeriods: boolean;
  canConfigureOrg: boolean;
  canExportReports: boolean;
  canOverrideClosedPeriod: boolean;
  assignedClubId: string;
}
