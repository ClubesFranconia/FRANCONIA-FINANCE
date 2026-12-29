import type {
  AccountingPeriod,
  AccountType,
  Budget,
  Club,
  DashboardFilters,
  RolePermissions,
  RoleType,
  Transaction,
  TransactionCategory,
} from '../types/finance.ts';

export const ROLE_LABELS: Record<RoleType, string> = {
  admin_general: 'Administrador general',
  tesorero_general: 'Tesorero general',
  director_club: 'Director de club',
  tesorero_club: 'Tesorero de club',
  pendiente: 'Pendiente de asignación',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia bancaria',
  deposito: 'Depósito bancario',
  otro: 'Otro',
};

export const ACCOUNT_LABELS: Record<AccountType, string> = {
  caja_general: 'Caja General',
  caja_chica: 'Caja Chica',
};

export const PARENT_ENTITY_ID = 'ministerio-franconia';

export function normalizeAccountType(raw?: string | null): AccountType {
  return raw === 'caja_chica' ? 'caja_chica' : 'caja_general';
}

export const BUDGET_SCOPE_LABELS: Record<string, string> = {
  club: 'Presupuesto de club',
  actividad: 'Actividad especial',
  campamento: 'Campamento',
  camporee: 'Camporee',
  anual: 'Año fiscal',
};

export function formatDOP(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = new Intl.NumberFormat('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return safe < 0 ? `-RD$ ${absFormatted}` : `RD$ ${absFormatted}`;
}

export function formatDateTimeSantoDomingo(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat('es-DO', {
      timeZone: 'America/Santo_Domingo',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return isoString;
  }
}

export function getPeriodKey(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Formato de fecha inválido. Debe ser YYYY-MM-DD.');
  }
  return dateStr.slice(0, 7);
}

export function generateRecordNumber(
  prefix: 'ING' | 'EGR' | 'TRF' | 'REV',
  year: number,
  existingCount: number
): string {
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-${year}-${seq}`;
}

export function getRolePermissions(role: RoleType, assignedClubId: string): RolePermissions {
  switch (role) {
    case 'admin_general':
      return {
        canViewAllClubs: true,
        canCreateTransaction: true,
        canVoidTransaction: true,
        canCreateTransfer: true,
        canTransferBetweenClubs: true,
        canManageBudgets: true,
        canManageUsers: true,
        canManageCategories: true,
        canClosePeriods: true,
        canConfigureOrg: true,
        canExportReports: true,
        canOverrideClosedPeriod: true,
        assignedClubId,
      };
    case 'tesorero_general':
      return {
        canViewAllClubs: true,
        canCreateTransaction: true,
        canVoidTransaction: true,
        canCreateTransfer: true,
        canTransferBetweenClubs: false,
        canManageBudgets: true,
        canManageUsers: false,
        canManageCategories: false,
        canClosePeriods: true,
        canConfigureOrg: false,
        canExportReports: true,
        canOverrideClosedPeriod: false,
        assignedClubId,
      };
    case 'director_club':
      return {
        canViewAllClubs: false,
        canCreateTransaction: false,
        canVoidTransaction: false,
        canCreateTransfer: false,
        canTransferBetweenClubs: false,
        canManageBudgets: false,
        canManageUsers: false,
        canManageCategories: false,
        canClosePeriods: false,
        canConfigureOrg: false,
        canExportReports: true,
        canOverrideClosedPeriod: false,
        assignedClubId,
      };
    case 'tesorero_club':
      return {
        canViewAllClubs: false,
        canCreateTransaction: true,
        canVoidTransaction: true,
        canCreateTransfer: true,
        canTransferBetweenClubs: false,
        canManageBudgets: true,
        canManageUsers: false,
        canManageCategories: false,
        canClosePeriods: false,
        canConfigureOrg: false,
        canExportReports: true,
        canOverrideClosedPeriod: false,
        assignedClubId,
      };
    default:
      return {
        canViewAllClubs: false,
        canCreateTransaction: false,
        canVoidTransaction: false,
        canCreateTransfer: false,
        canTransferBetweenClubs: false,
        canManageBudgets: false,
        canManageUsers: false,
        canManageCategories: false,
        canClosePeriods: false,
        canConfigureOrg: false,
        canExportReports: false,
        canOverrideClosedPeriod: false,
        assignedClubId,
      };
  }
}

export function isPeriodClosed(dateStr: string, periods: AccountingPeriod[]): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const monthKey = dateStr.slice(0, 7);
  const yearKey = dateStr.slice(0, 4);
  return periods.some(
    (p) =>
      p.status === 'cerrado' &&
      ((p.periodType === 'mensual' && p.periodKey === monthKey) ||
        (p.periodType === 'anual' && p.periodKey === yearKey))
  );
}

export interface TransactionValidationInput {
  concept: string;
  amount: number;
  date: string;
  clubId: string;
  categoryId: string;
  counterparty: string;
  allowClosedPeriodOverride?: boolean;
}

export function validateTransactionInput(
  input: TransactionValidationInput,
  periods: AccountingPeriod[],
  permissions: RolePermissions
): { valid: true } | { valid: false; error: string } {
  if (!permissions.canCreateTransaction) {
    return { valid: false, error: 'Su rol actual no tiene permisos para registrar movimientos.' };
  }
  if (!permissions.canViewAllClubs && input.clubId !== permissions.assignedClubId) {
    return { valid: false, error: 'Solo puede registrar movimientos para su club asignado.' };
  }
  if (!input.concept.trim() || input.concept.trim().length < 2) {
    return { valid: false, error: 'El concepto debe tener al menos 2 caracteres.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { valid: false, error: 'El monto debe ser mayor que RD$ 0.00.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { valid: false, error: 'La fecha debe tener formato YYYY-MM-DD.' };
  }
  if (!input.clubId) {
    return { valid: false, error: 'Debe seleccionar un club válido.' };
  }
  if (!input.categoryId) {
    return { valid: false, error: 'Debe seleccionar una categoría.' };
  }
  if (!input.counterparty.trim() || input.counterparty.trim().length < 2) {
    return { valid: false, error: 'Debe indicar la persona, entidad o proveedor.' };
  }
  if (isPeriodClosed(input.date, periods)) {
    if (!(permissions.canOverrideClosedPeriod && input.allowClosedPeriodOverride)) {
      return {
        valid: false,
        error: `El período contable correspondiente a ${input.date.slice(0, 7)} se encuentra cerrado.`,
      };
    }
  }
  return { valid: true };
}

export interface TransferValidationInput {
  fromClubId: string;
  toClubId: string;
  fromAccountType?: AccountType;
  toAccountType?: AccountType;
  amount: number;
  date: string;
  description: string;
}

export function validateTransferInput(
  input: TransferValidationInput,
  periods: AccountingPeriod[],
  permissions: RolePermissions,
  parentEntityId: string = PARENT_ENTITY_ID
): { valid: true } | { valid: false; error: string } {
  if (!permissions.canCreateTransfer) {
    return { valid: false, error: 'Su rol no tiene autorización para registrar transferencias.' };
  }
  if (!input.fromClubId || !input.toClubId) {
    return { valid: false, error: 'Debe seleccionar el club de origen y el club de destino.' };
  }
  const fromAcc = normalizeAccountType(input.fromAccountType);
  const toAcc = normalizeAccountType(input.toAccountType);
  if (input.fromClubId === input.toClubId && fromAcc === toAcc) {
    return { valid: false, error: 'La cuenta de origen y la cuenta de destino no pueden ser iguales.' };
  }
  if (!permissions.canTransferBetweenClubs) {
    if (input.fromClubId !== permissions.assignedClubId) {
      return { valid: false, error: 'Solo puede transferir fondos desde su propia entidad o club asignado.' };
    }
    const isSameClub = input.toClubId === permissions.assignedClubId;
    const isToMinistry = input.toClubId === parentEntityId;
    if (!isSameClub && !isToMinistry) {
      return {
        valid: false,
        error:
          'Solo el Administrador general puede transferir entre clubes. Puedes transferir entre tus propias cuentas o hacia el Ministerio.',
      };
    }
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { valid: false, error: 'El monto de la transferencia debe ser mayor que cero.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { valid: false, error: 'La fecha debe tener formato YYYY-MM-DD.' };
  }
  if (!input.description.trim() || input.description.trim().length < 3) {
    return { valid: false, error: 'Ingrese una descripción clara de la transferencia.' };
  }
  if (isPeriodClosed(input.date, periods) && !permissions.canOverrideClosedPeriod) {
    return {
      valid: false,
      error: `El período ${input.date.slice(0, 7)} está cerrado para transferencias.`,
    };
  }
  return { valid: true };
}

export function filterTransactions(
  transactions: Transaction[],
  filters: DashboardFilters
): Transaction[] {
  return transactions.filter((tx) => {
    if (filters.clubId !== 'all' && tx.clubId !== filters.clubId) return false;
    if (filters.categoryId !== 'all' && tx.categoryId !== filters.categoryId) return false;
    if (filters.accountType && filters.accountType !== 'all') {
      if (normalizeAccountType(tx.accountType) !== filters.accountType) return false;
    }
    if (filters.year !== 'all' && !tx.date.startsWith(filters.year)) return false;
    if (filters.month !== 'all' && tx.date.slice(5, 7) !== filters.month) return false;
    if (filters.dateFrom && tx.date < filters.dateFrom) return false;
    if (filters.dateTo && tx.date > filters.dateTo) return false;
    return true;
  });
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  availableBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  confirmedCount: number;
  voidedCount: number;
}

/**
 * Computes financial summary strictly using confirmed transactions.
 * CRITICAL ACCOUNTING RULE:
 * - When evaluating consolidated view (clubId === 'all'), internal transfer legs
 *   (isInternalTransfer === true) are excluded from totalIncome/totalExpense
 *   to avoid double counting across Ministerio and Clubs.
 * - When evaluating a specific club (clubId !== 'all'), internal transfers DO
 *   affect that club's cash inflows/outflows and balance.
 */
function buildVoidedSet(transactions: Transaction[]): Set<string> {
  const voided = new Set<string>();
  for (const tx of transactions) {
    if (tx.status === 'anulado') voided.add(tx.id);
  }
  return voided;
}

function isExcludedFromBalance(tx: Transaction, voidedIds: Set<string>): boolean {
  if (tx.status === 'anulado') return true;
  if (tx.isReversal && tx.reversedTxId && voidedIds.has(tx.reversedTxId)) return true;
  return false;
}

export function computeFinancialSummary(
  transactions: Transaction[],
  filters: DashboardFilters,
  referenceMonthKey: string
): FinancialSummary {
  const voidedIds = buildVoidedSet(transactions);
  const scoped = filterTransactions(transactions, filters);
  const isConsolidated =
    filters.clubId === 'all' && (!filters.accountType || filters.accountType === 'all');

  let totalIncome = 0;
  let totalExpense = 0;
  let monthlyIncome = 0;
  let monthlyExpense = 0;
  let confirmedCount = 0;
  let voidedCount = 0;

  for (const tx of scoped) {
    if (tx.status === 'anulado') {
      voidedCount++;
      continue;
    }
    if (isExcludedFromBalance(tx, voidedIds)) {
      continue;
    }
    confirmedCount++;
    if (isConsolidated && tx.isInternalTransfer) {
      continue;
    }
    if (tx.type === 'ingreso') {
      totalIncome += tx.amount;
      if (tx.periodKey === referenceMonthKey) monthlyIncome += tx.amount;
    } else {
      totalExpense += tx.amount;
      if (tx.periodKey === referenceMonthKey) monthlyExpense += tx.amount;
    }
  }

  const netBalance = totalIncome - totalExpense;
  return {
    totalIncome,
    totalExpense,
    netBalance,
    availableBalance: netBalance,
    monthlyIncome,
    monthlyExpense,
    confirmedCount,
    voidedCount,
  };
}

export interface ClubFinancialState {
  club: Club;
  income: number;
  expense: number;
  transfersIn: number;
  transfersOut: number;
  cajaGeneralBalance: number;
  cajaChicaBalance: number;
  balance: number;
  transactionCount: number;
}

export function computeClubBalances(
  clubs: Club[],
  transactions: Transaction[]
): ClubFinancialState[] {
  const voidedIds = buildVoidedSet(transactions);
  return clubs.map((club) => {
    let income = 0;
    let expense = 0;
    let transfersIn = 0;
    let transfersOut = 0;
    let cajaGeneralBalance = 0;
    let cajaChicaBalance = 0;
    let transactionCount = 0;

    for (const tx of transactions) {
      if (tx.clubId !== club.id || isExcludedFromBalance(tx, voidedIds)) continue;
      transactionCount++;
      const signed = tx.type === 'ingreso' ? tx.amount : -tx.amount;
      if (normalizeAccountType(tx.accountType) === 'caja_chica') {
        cajaChicaBalance += signed;
      } else {
        cajaGeneralBalance += signed;
      }
      if (tx.isInternalTransfer) {
        if (tx.type === 'ingreso') transfersIn += tx.amount;
        else transfersOut += tx.amount;
      } else {
        if (tx.type === 'ingreso') income += tx.amount;
        else expense += tx.amount;
      }
    }

    const balance = income + transfersIn - (expense + transfersOut);
    return {
      club,
      income,
      expense,
      transfersIn,
      transfersOut,
      cajaGeneralBalance,
      cajaChicaBalance,
      balance,
      transactionCount,
    };
  });
}

export interface AccountBalancesSummary {
  cajaGeneralIncome: number;
  cajaGeneralExpense: number;
  cajaGeneralBalance: number;
  cajaGeneralCount: number;
  cajaChicaIncome: number;
  cajaChicaExpense: number;
  cajaChicaBalance: number;
  cajaChicaCount: number;
  totalBalance: number;
}

export function computeAccountBalances(
  transactions: Transaction[],
  filters: DashboardFilters
): AccountBalancesSummary {
  const voidedIds = buildVoidedSet(transactions);
  // Ignore filters.accountType so both Caja General and Caja Chica cards show real side-by-side totals
  const scoped = filterTransactions(transactions, { ...filters, accountType: 'all' });

  let cajaGeneralIncome = 0;
  let cajaGeneralExpense = 0;
  let cajaGeneralCount = 0;
  let cajaChicaIncome = 0;
  let cajaChicaExpense = 0;
  let cajaChicaCount = 0;

  for (const tx of scoped) {
    if (isExcludedFromBalance(tx, voidedIds)) continue;
    const acc = normalizeAccountType(tx.accountType);
    if (acc === 'caja_chica') {
      cajaChicaCount++;
      if (tx.type === 'ingreso') cajaChicaIncome += tx.amount;
      else cajaChicaExpense += tx.amount;
    } else {
      cajaGeneralCount++;
      if (tx.type === 'ingreso') cajaGeneralIncome += tx.amount;
      else cajaGeneralExpense += tx.amount;
    }
  }

  const cajaGeneralBalance = cajaGeneralIncome - cajaGeneralExpense;
  const cajaChicaBalance = cajaChicaIncome - cajaChicaExpense;
  return {
    cajaGeneralIncome,
    cajaGeneralExpense,
    cajaGeneralBalance,
    cajaGeneralCount,
    cajaChicaIncome,
    cajaChicaExpense,
    cajaChicaBalance,
    cajaChicaCount,
    totalBalance: cajaGeneralBalance + cajaChicaBalance,
  };
}

export interface CategoryDistribution {
  categoryId: string;
  categoryName: string;
  amount: number;
  percentage: number;
}

export function computeExpenseByCategory(
  transactions: Transaction[],
  categories: TransactionCategory[],
  includeInternalTransfers = false
): CategoryDistribution[] {
  const totals = new Map<string, { name: string; amount: number }>();
  for (const cat of categories) {
    if (cat.type === 'egreso') {
      totals.set(cat.id, { name: cat.name, amount: 0 });
    }
  }

  let grandTotal = 0;
  for (const tx of transactions) {
    if (tx.status !== 'confirmado' || tx.type !== 'egreso') continue;
    if (!includeInternalTransfers && tx.isInternalTransfer) continue;
    grandTotal += tx.amount;
    const prev = totals.get(tx.categoryId);
    if (prev) {
      prev.amount += tx.amount;
    } else {
      totals.set(tx.categoryId, { name: tx.categoryName, amount: tx.amount });
    }
  }

  return Array.from(totals.entries())
    .map(([categoryId, info]) => ({
      categoryId,
      categoryName: info.name,
      amount: info.amount,
      percentage: grandTotal > 0 ? (info.amount / grandTotal) * 100 : 0,
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

const MONTH_NAMES_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export interface MonthlyChartPoint {
  monthKey: string;
  label: string;
  ingresos: number;
  egresos: number;
  balance: number;
}

export function computeMonthlySeries(
  transactions: Transaction[],
  year: number,
  isConsolidated: boolean
): MonthlyChartPoint[] {
  const points: MonthlyChartPoint[] = MONTH_NAMES_SHORT.map((label, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    return {
      monthKey: `${year}-${mm}`,
      label,
      ingresos: 0,
      egresos: 0,
      balance: 0,
    };
  });

  for (const tx of transactions) {
    if (tx.status !== 'confirmado') continue;
    if (isConsolidated && tx.isInternalTransfer) continue;
    if (!tx.date.startsWith(`${year}-`)) continue;
    const monthIndex = Number(tx.date.slice(5, 7)) - 1;
    if (monthIndex < 0 || monthIndex > 11) continue;
    if (tx.type === 'ingreso') points[monthIndex].ingresos += tx.amount;
    else points[monthIndex].egresos += tx.amount;
  }

  for (const pt of points) {
    pt.balance = pt.ingresos - pt.egresos;
  }

  return points;
}

export type BudgetAlertLevel = 'normal' | 'alerta_80' | 'excedido';

export interface BudgetMetrics {
  budget: Budget;
  executedAmount: number;
  remainingAmount: number;
  executionPercent: number;
  alertLevel: BudgetAlertLevel;
}

export function computeBudgetMetrics(
  budget: Budget,
  transactions: Transaction[]
): BudgetMetrics {
  const itemCategoryIds = new Set((budget.items || []).map((i) => i.categoryId));

  let executedAmount = 0;
  for (const tx of transactions) {
    if (tx.status !== 'confirmado' || tx.type !== 'egreso' || tx.isInternalTransfer) continue;
    if (tx.clubId !== budget.clubId) continue;
    if (!tx.date.startsWith(`${budget.fiscalYear}-`)) continue;

    if (itemCategoryIds.size > 0) {
      if (itemCategoryIds.has(tx.categoryId)) {
        executedAmount += tx.amount;
      }
    } else {
      // Match by scope if no explicit items
      if (budget.scopeType === 'campamento' && tx.categoryName.toLowerCase().includes('campamento')) {
        executedAmount += tx.amount;
      } else if (budget.scopeType === 'camporee' && tx.categoryName.toLowerCase().includes('camporee')) {
        executedAmount += tx.amount;
      } else if (budget.scopeType === 'actividad' && tx.categoryName.toLowerCase().includes('actividad')) {
        executedAmount += tx.amount;
      } else if (budget.scopeType === 'club' || budget.scopeType === 'anual') {
        executedAmount += tx.amount;
      }
    }
  }

  const executionPercent =
    budget.allocatedAmount > 0 ? (executedAmount / budget.allocatedAmount) * 100 : 0;
  const remainingAmount = budget.allocatedAmount - executedAmount;

  let alertLevel: BudgetAlertLevel = 'normal';
  if (executionPercent >= 100) alertLevel = 'excedido';
  else if (executionPercent >= 80) alertLevel = 'alerta_80';

  return {
    budget,
    executedAmount,
    remainingAmount,
    executionPercent,
    alertLevel,
  };
}
