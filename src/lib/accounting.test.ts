import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAccountBalances,
  computeBudgetMetrics,
  computeClubBalances,
  computeFinancialSummary,
  filterTransactions,
  formatDOP,
  generateRecordNumber,
  getRolePermissions,
  validateTransactionInput,
  validateTransferInput,
} from './accounting';
import type { AccountingPeriod, Budget, Club, DashboardFilters, Transaction } from '../types/finance';

const CLUBS: Club[] = [
  { id: 'ministerio-franconia', name: 'Ministerio de Clubes Franconia', shortName: 'Ministerio', type: 'ministerio', isParentEntity: true, active: true },
  { id: 'aventureros-delfines', name: 'Aventureros – Delfines de Cristo', shortName: 'Aventureros', type: 'aventureros', isParentEntity: false, active: true },
  { id: 'conquistadores-javerim', name: 'Conquistadores – Javerim', shortName: 'Conquistadores', type: 'conquistadores', isParentEntity: false, active: true },
];

const DEFAULT_FILTERS: DashboardFilters = {
  dateFrom: '',
  dateTo: '',
  month: 'all',
  year: '2026',
  clubId: 'all',
  categoryId: 'all',
};

const SAMPLE_TXS: Transaction[] = [
  {
    id: 'tx-1',
    recordNumber: 'ING-2026-0001',
    type: 'ingreso',
    status: 'confirmado',
    isInternalTransfer: false,
    isReversal: false,
    concept: 'Ofrenda misionera',
    amount: 20000,
    date: '2026-11-05',
    periodKey: '2026-11',
    clubId: 'ministerio-franconia',
    categoryId: 'cat-ofrendas',
    categoryName: 'Ofrendas',
    counterparty: 'Iglesia Central Franconia',
    paymentMethod: 'transferencia',
    createdByUid: 'u1',
    createdByName: 'Admin',
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:00:00Z',
  },
  {
    id: 'tx-2',
    recordNumber: 'EGR-2026-0001',
    type: 'egreso',
    status: 'confirmado',
    isInternalTransfer: false,
    isReversal: false,
    concept: 'Compra de pañoletas',
    amount: 5000,
    date: '2026-11-10',
    periodKey: '2026-11',
    clubId: 'conquistadores-javerim',
    categoryId: 'cat-uniformes',
    categoryName: 'Uniformes',
    counterparty: 'Casa Scout RD',
    paymentMethod: 'efectivo',
    createdByUid: 'u1',
    createdByName: 'Admin',
    createdAt: '2026-11-10T10:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
  },
  {
    id: 'tx-3',
    recordNumber: 'TRF-2026-0001-OUT',
    type: 'egreso',
    status: 'confirmado',
    isInternalTransfer: true,
    transferId: 'trf-1',
    isReversal: false,
    concept: 'Transferencia a Conquistadores',
    amount: 8000,
    date: '2026-11-12',
    periodKey: '2026-11',
    clubId: 'ministerio-franconia',
    categoryId: 'cat-transferencia',
    categoryName: 'Transferencia interna',
    counterparty: 'Conquistadores – Javerim',
    paymentMethod: 'transferencia',
    createdByUid: 'u1',
    createdByName: 'Admin',
    createdAt: '2026-11-12T10:00:00Z',
    updatedAt: '2026-11-12T10:00:00Z',
  },
  {
    id: 'tx-4',
    recordNumber: 'TRF-2026-0001-IN',
    type: 'ingreso',
    status: 'confirmado',
    isInternalTransfer: true,
    transferId: 'trf-1',
    isReversal: false,
    concept: 'Transferencia desde Ministerio',
    amount: 8000,
    date: '2026-11-12',
    periodKey: '2026-11',
    clubId: 'conquistadores-javerim',
    categoryId: 'cat-transferencia',
    categoryName: 'Transferencia interna',
    counterparty: 'Ministerio de Clubes Franconia',
    paymentMethod: 'transferencia',
    createdByUid: 'u1',
    createdByName: 'Admin',
    createdAt: '2026-11-12T10:00:00Z',
    updatedAt: '2026-11-12T10:00:00Z',
  },
  {
    id: 'tx-5',
    recordNumber: 'EGR-2026-0002',
    type: 'egreso',
    status: 'anulado',
    isInternalTransfer: false,
    isReversal: false,
    concept: 'Gasto duplicado anulado',
    amount: 99999,
    date: '2026-11-15',
    periodKey: '2026-11',
    clubId: 'aventureros-delfines',
    categoryId: 'cat-otros',
    categoryName: 'Otros gastos',
    counterparty: 'Proveedor X',
    paymentMethod: 'efectivo',
    createdByUid: 'u1',
    createdByName: 'Admin',
    createdAt: '2026-11-15T10:00:00Z',
    updatedAt: '2026-11-15T10:00:00Z',
  },
];

test('consolidated financial summary excludes internal transfers and voided records', () => {
  const summary = computeFinancialSummary(SAMPLE_TXS, DEFAULT_FILTERS, '2026-11');
  assert.equal(summary.totalIncome, 20000);
  assert.equal(summary.totalExpense, 5000);
  assert.equal(summary.netBalance, 15000);
  assert.equal(summary.voidedCount, 1);
});

test('individual club balances include internal transfer inflows and outflows', () => {
  const balances = computeClubBalances(CLUBS, SAMPLE_TXS);
  const ministerio = balances.find((b) => b.club.id === 'ministerio-franconia')!;
  const conq = balances.find((b) => b.club.id === 'conquistadores-javerim')!;
  const aventureros = balances.find((b) => b.club.id === 'aventureros-delfines')!;

  assert.equal(ministerio.balance, 12000); // 20,000 - 8,000 transfer out
  assert.equal(conq.balance, 3000); // 8,000 transfer in - 5,000 expense
  assert.equal(aventureros.balance, 0); // voided tx ignored
  assert.equal(ministerio.balance + conq.balance + aventureros.balance, 15000);
});

test('validateTransactionInput rejects non-positive amounts and closed periods without override', () => {
  const periods: AccountingPeriod[] = [
    { id: '2026-10', periodKey: '2026-10', periodType: 'mensual', year: 2026, month: 10, status: 'cerrado' },
  ];
  const treasurerPerms = getRolePermissions('tesorero_club', 'conquistadores-javerim');

  const negResult = validateTransactionInput(
    { concept: 'Prueba', amount: -100, date: '2026-11-20', clubId: 'conquistadores-javerim', categoryId: 'cat-1', counterparty: 'Juan' },
    periods,
    treasurerPerms
  );
  assert.equal(negResult.valid, false);

  const closedResult = validateTransactionInput(
    { concept: 'Prueba', amount: 500, date: '2026-10-15', clubId: 'conquistadores-javerim', categoryId: 'cat-1', counterparty: 'Juan' },
    periods,
    treasurerPerms
  );
  assert.equal(closedResult.valid, false);

  const wrongClubResult = validateTransactionInput(
    { concept: 'Prueba', amount: 500, date: '2026-11-20', clubId: 'aventureros-delfines', categoryId: 'cat-1', counterparty: 'Juan' },
    periods,
    treasurerPerms
  );
  assert.equal(wrongClubResult.valid, false);
});

test('validateTransferInput rejects same club and honors director read-only restriction', () => {
  const adminPerms = getRolePermissions('admin_general', 'ministerio-franconia');
  const directorPerms = getRolePermissions('director_club', 'conquistadores-javerim');

  const sameClub = validateTransferInput(
    { fromClubId: 'conquistadores-javerim', toClubId: 'conquistadores-javerim', amount: 1000, date: '2026-11-20', description: 'Test' },
    [],
    adminPerms
  );
  assert.equal(sameClub.valid, false);

  const directorAttempt = validateTransferInput(
    { fromClubId: 'conquistadores-javerim', toClubId: 'aventureros-delfines', amount: 1000, date: '2026-11-20', description: 'Test' },
    [],
    directorPerms
  );
  assert.equal(directorAttempt.valid, false);
});

test('computeBudgetMetrics calculates 80% warning and >=100% exceeded alerts', () => {
  const budget80: Budget = {
    id: 'b-1',
    name: 'Presupuesto Uniformes',
    scopeType: 'club',
    clubId: 'conquistadores-javerim',
    fiscalYear: 2026,
    allocatedAmount: 6000,
    status: 'activo',
    createdByUid: 'u1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    items: [{ id: 'bi-1', budgetId: 'b-1', categoryId: 'cat-uniformes', categoryName: 'Uniformes', description: 'Pañoletas', allocatedAmount: 6000 }],
  };
  const metrics80 = computeBudgetMetrics(budget80, SAMPLE_TXS);
  assert.equal(metrics80.executedAmount, 5000);
  assert.equal(metrics80.alertLevel, 'alerta_80');

  const budgetOver: Budget = { ...budget80, allocatedAmount: 4000 };
  const metricsOver = computeBudgetMetrics(budgetOver, SAMPLE_TXS);
  assert.equal(metricsOver.alertLevel, 'excedido');
});

test('formatDOP and generateRecordNumber format cleanly', () => {
  assert.equal(formatDOP(12500.5).startsWith('RD$ '), true);
  assert.equal(generateRecordNumber('ING', 2026, 7), 'ING-2026-0008');
});

test('validateTransferInput allows same-club accounts and ministry transfers while blocking club-to-club for non-admins', () => {
  const adminPerms = getRolePermissions('admin_general', 'ministerio-franconia');
  const generalTreasurer = getRolePermissions('tesorero_general', 'ministerio-franconia');
  const clubTreasurer = getRolePermissions('tesorero_club', 'conquistadores-javerim');

  const replenishOk = validateTransferInput(
    {
      fromClubId: 'conquistadores-javerim',
      toClubId: 'conquistadores-javerim',
      fromAccountType: 'caja_general',
      toAccountType: 'caja_chica',
      amount: 2500,
      date: '2026-11-20',
      description: 'Reposición de Caja Chica',
    },
    [],
    clubTreasurer
  );
  assert.equal(replenishOk.valid, true);

  const toMinistryOk = validateTransferInput(
    {
      fromClubId: 'conquistadores-javerim',
      toClubId: 'ministerio-franconia',
      fromAccountType: 'caja_general',
      toAccountType: 'caja_general',
      amount: 1500,
      date: '2026-11-20',
      description: 'Aporte al Ministerio',
    },
    [],
    clubTreasurer
  );
  assert.equal(toMinistryOk.valid, true);

  const clubToOtherClubRejected = validateTransferInput(
    {
      fromClubId: 'conquistadores-javerim',
      toClubId: 'aventureros-delfines',
      fromAccountType: 'caja_general',
      toAccountType: 'caja_general',
      amount: 1000,
      date: '2026-11-20',
      description: 'No permitido entre clubes',
    },
    [],
    clubTreasurer
  );
  assert.equal(clubToOtherClubRejected.valid, false);

  const generalTreasurerOtherClubRejected = validateTransferInput(
    {
      fromClubId: 'ministerio-franconia',
      toClubId: 'conquistadores-javerim',
      fromAccountType: 'caja_general',
      toAccountType: 'caja_general',
      amount: 1000,
      date: '2026-11-20',
      description: 'No permitido para tesorero general',
    },
    [],
    generalTreasurer
  );
  assert.equal(generalTreasurerOtherClubRejected.valid, false);

  const adminBetweenClubsOk = validateTransferInput(
    {
      fromClubId: 'ministerio-franconia',
      toClubId: 'conquistadores-javerim',
      fromAccountType: 'caja_general',
      toAccountType: 'caja_general',
      amount: 1000,
      date: '2026-11-20',
      description: 'Asignación aprobada por admin',
    },
    [],
    adminPerms
  );
  assert.equal(adminBetweenClubsOk.valid, true);

  const sameAccountRejected = validateTransferInput(
    {
      fromClubId: 'conquistadores-javerim',
      toClubId: 'conquistadores-javerim',
      fromAccountType: 'caja_chica',
      toAccountType: 'caja_chica',
      amount: 500,
      date: '2026-11-20',
      description: 'Inválido',
    },
    [],
    clubTreasurer
  );
  assert.equal(sameAccountRejected.valid, false);
});

test('computeAccountBalances and account filtering track Caja General and Caja Chica accurately', () => {
  const accountTxs: Transaction[] = [
    {
      ...SAMPLE_TXS[0],
      id: 'acc-1',
      clubId: 'ministerio-franconia',
      type: 'ingreso',
      amount: 10000,
      accountType: 'caja_general',
      isInternalTransfer: false,
    },
    {
      ...SAMPLE_TXS[2],
      id: 'acc-2',
      clubId: 'ministerio-franconia',
      type: 'egreso',
      amount: 2500,
      accountType: 'caja_general',
      isInternalTransfer: true,
    },
    {
      ...SAMPLE_TXS[3],
      id: 'acc-3',
      clubId: 'ministerio-franconia',
      type: 'ingreso',
      amount: 2500,
      accountType: 'caja_chica',
      isInternalTransfer: true,
    },
    {
      ...SAMPLE_TXS[1],
      id: 'acc-4',
      clubId: 'ministerio-franconia',
      type: 'egreso',
      amount: 500,
      accountType: 'caja_chica',
      isInternalTransfer: false,
    },
  ];

  const accSummary = computeAccountBalances(accountTxs, DEFAULT_FILTERS);
  assert.equal(accSummary.cajaGeneralIncome, 10000);
  assert.equal(accSummary.cajaGeneralExpense, 2500);
  assert.equal(accSummary.cajaGeneralBalance, 7500);
  assert.equal(accSummary.cajaChicaIncome, 2500);
  assert.equal(accSummary.cajaChicaExpense, 500);
  assert.equal(accSummary.cajaChicaBalance, 2000);
  assert.equal(accSummary.totalBalance, 9500);

  const cajaChicaOnly = filterTransactions(accountTxs, {
    ...DEFAULT_FILTERS,
    accountType: 'caja_chica',
  });
  assert.equal(cajaChicaOnly.length, 2);

  const summaryCajaChica = computeFinancialSummary(
    accountTxs,
    { ...DEFAULT_FILTERS, accountType: 'caja_chica' },
    '2026-11'
  );
  assert.equal(summaryCajaChica.totalIncome, 2500);
  assert.equal(summaryCajaChica.totalExpense, 500);
  assert.equal(summaryCajaChica.netBalance, 2000);

  const clubBalances = computeClubBalances([CLUBS[0]], accountTxs);
  assert.equal(clubBalances[0].cajaGeneralBalance, 7500);
  assert.equal(clubBalances[0].cajaChicaBalance, 2000);
  assert.equal(clubBalances[0].balance, 9500);
});
