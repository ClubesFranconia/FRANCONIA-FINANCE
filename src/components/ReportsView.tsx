import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  ACCOUNT_LABELS,
  computeAccountBalances,
  computeBudgetMetrics,
  computeClubBalances,
  computeExpenseByCategory,
  computeFinancialSummary,
  computeMonthlySeries,
  filterTransactions,
  formatDOP,
  normalizeAccountType,
} from '../lib/accounting';
import { exportReportToExcel, exportReportToPDF } from '../services/exportService';
import type {
  AccountType,
  Budget,
  Club,
  Organization,
  RolePermissions,
  Transaction,
  TransactionCategory,
  Transfer,
  UserRoleRecord,
} from '../types/finance';

type ReportKind =
  | 'ingresos'
  | 'egresos'
  | 'estado_resultados'
  | 'balance_financiero'
  | 'por_cuenta'
  | 'por_club'
  | 'por_categoria'
  | 'mensual'
  | 'anual'
  | 'presupuestos'
  | 'transferencias';

const REPORT_OPTIONS: { id: ReportKind; label: string }[] = [
  { id: 'ingresos', label: 'Informe general de ingresos' },
  { id: 'egresos', label: 'Informe general de egresos' },
  { id: 'estado_resultados', label: 'Estado de resultados' },
  { id: 'balance_financiero', label: 'Balance financiero' },
  { id: 'por_cuenta', label: 'Estado de Caja General y Caja Chica' },
  { id: 'por_club', label: 'Informe por club' },
  { id: 'por_categoria', label: 'Informe por categoría' },
  { id: 'mensual', label: 'Informe mensual' },
  { id: 'anual', label: 'Informe anual' },
  { id: 'presupuestos', label: 'Informe de presupuestos' },
  { id: 'transferencias', label: 'Historial de transferencias' },
];

interface ReportsViewProps {
  organization: Organization;
  clubs: Club[];
  categories: TransactionCategory[];
  transactions: Transaction[];
  transfers: Transfer[];
  budgets: Budget[];
  userRole: UserRoleRecord;
  permissions: RolePermissions;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  organization,
  clubs,
  categories,
  transactions,
  transfers,
  budgets,
  userRole,
  permissions,
}) => {
  const [reportKind, setReportKind] = useState<ReportKind>('estado_resultados');
  const [clubId, setClubId] = useState(
    permissions.canViewAllClubs ? 'all' : permissions.assignedClubId
  );
  const [accountFilter, setAccountFilter] = useState<'all' | AccountType>('all');
  const [dateFrom, setDateFrom] = useState('2026-01-01');
  const [dateTo, setDateTo] = useState('2026-12-31');
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedMonth, setSelectedMonth] = useState('11');

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const effectiveClubId = permissions.canViewAllClubs ? clubId : permissions.assignedClubId;
  const accountLabelSuffix =
    accountFilter === 'all' ? '' : ` · ${ACCOUNT_LABELS[accountFilter]}`;
  const clubLabel =
    (effectiveClubId === 'all'
      ? 'Ministerio de Clubes Franconia (Consolidado)'
      : clubMap.get(effectiveClubId) || effectiveClubId) + accountLabelSuffix;

  const builtReport = useMemo(() => {
    const baseFilters = {
      dateFrom,
      dateTo,
      month: reportKind === 'mensual' ? selectedMonth : 'all',
      year: reportKind === 'anual' || reportKind === 'mensual' ? selectedYear : 'all',
      clubId: effectiveClubId,
      categoryId: 'all',
      accountType: accountFilter,
    };
    const scopedTxs = filterTransactions(transactions, baseFilters).filter(
      (t) => t.status === 'confirmado' && !t.isReversal
    );

    if (reportKind === 'ingresos' || reportKind === 'egresos') {
      const targetType = reportKind === 'ingresos' ? 'ingreso' : 'egreso';
      const includeTransfers = effectiveClubId !== 'all' || accountFilter !== 'all';
      const list = scopedTxs.filter(
        (t) => t.type === targetType && (includeTransfers || !t.isInternalTransfer)
      );
      const total = list.reduce((acc, t) => acc + t.amount, 0);
      return {
        title: reportKind === 'ingresos' ? 'Informe General de Ingresos' : 'Informe General de Egresos',
        subtitle: `Detalle de ${reportKind} confirmados`,
        columns: ['N.º Registro', 'Fecha', 'Club', 'Cuenta', 'Categoría', 'Concepto', 'Pagador/Proveedor', 'Monto (DOP)'],
        rows: list.map((t) => [
          t.recordNumber,
          t.date,
          clubMap.get(t.clubId) || t.clubId,
          ACCOUNT_LABELS[normalizeAccountType(t.accountType)],
          t.categoryName,
          t.concept,
          t.counterparty,
          formatDOP(t.amount),
        ]),
        totals: [{ label: `Total ${reportKind}`, value: total }],
      };
    }

    if (reportKind === 'por_cuenta') {
      const accountScopeFilters = { ...baseFilters, accountType: 'all' as const };
      const accSummary = computeAccountBalances(transactions, accountScopeFilters);
      const allAccTxs = filterTransactions(transactions, accountScopeFilters).filter(
        (t) => t.status === 'confirmado' && !t.isReversal
      );
      const clubRows = computeClubBalances(
        effectiveClubId === 'all' ? clubs : clubs.filter((c) => c.id === effectiveClubId),
        allAccTxs
      );
      return {
        title: 'Estado de Caja General y Caja Chica',
        subtitle: 'Disponibilidad por cuenta contable en cada entidad y consolidado',
        columns: ['Entidad / Club', 'Movimientos', 'Caja General (DOP)', 'Caja Chica (DOP)', 'Saldo Total (DOP)'],
        rows: clubRows.map((c) => [
          c.club.name,
          c.transactionCount,
          formatDOP(c.cajaGeneralBalance),
          formatDOP(c.cajaChicaBalance),
          formatDOP(c.balance),
        ]),
        totals: [
          { label: 'Saldo en Caja General', value: accSummary.cajaGeneralBalance },
          { label: 'Saldo en Caja Chica', value: accSummary.cajaChicaBalance },
          { label: 'Saldo Total Disponible', value: accSummary.totalBalance },
        ],
      };
    }

    if (reportKind === 'estado_resultados' || reportKind === 'balance_financiero') {
      const summary = computeFinancialSummary(
        transactions,
        baseFilters,
        `${selectedYear}-${selectedMonth}`
      );
      const clubRows = computeClubBalances(
        effectiveClubId === 'all' ? clubs : clubs.filter((c) => c.id === effectiveClubId),
        scopedTxs
      );
      return {
        title:
          reportKind === 'estado_resultados'
            ? 'Estado de Resultados Financiero'
            : 'Balance Financiero Institucional',
        subtitle:
          reportKind === 'estado_resultados'
            ? 'Resumen de ingresos, egresos y excedente neto por entidad'
            : 'Posición de saldos disponibles por club y consolidado ministerial',
        columns: ['Entidad / Club', 'Ingresos Propios', 'Egresos Propios', 'Transf. Netas', 'Balance Disponible'],
        rows: clubRows.map((c) => [
          c.club.name,
          formatDOP(c.income),
          formatDOP(c.expense),
          formatDOP(c.transfersIn - c.transfersOut),
          formatDOP(c.balance),
        ]),
        totals: [
          { label: 'Total Ingresos Consolidados', value: summary.totalIncome },
          { label: 'Total Egresos Consolidados', value: summary.totalExpense },
          { label: 'Balance Neto Disponible', value: summary.netBalance },
        ],
      };
    }

    if (reportKind === 'por_club') {
      const balances = computeClubBalances(
        effectiveClubId === 'all' ? clubs : clubs.filter((c) => c.id === effectiveClubId),
        scopedTxs
      );
      const totalBal = balances.reduce((acc, b) => acc + b.balance, 0);
      return {
        title: 'Informe Financiero por Club',
        subtitle: 'Desglose comparativo de ingresos, egresos y saldo por club',
        columns: ['Club', 'Movimientos', 'Ingresos', 'Transf. Recibidas', 'Egresos', 'Transf. Enviadas', 'Saldo'],
        rows: balances.map((b) => [
          b.club.name,
          b.transactionCount,
          formatDOP(b.income),
          formatDOP(b.transfersIn),
          formatDOP(b.expense),
          formatDOP(b.transfersOut),
          formatDOP(b.balance),
        ]),
        totals: [{ label: 'Saldo Total Consolidado', value: totalBal }],
      };
    }

    if (reportKind === 'por_categoria') {
      const dist = computeExpenseByCategory(
        scopedTxs,
        categories,
        effectiveClubId !== 'all' || accountFilter !== 'all'
      );
      const total = dist.reduce((acc, d) => acc + d.amount, 0);
      return {
        title: 'Informe de Egresos por Categoría',
        subtitle: 'Distribución porcentual y monetaria de gastos',
        columns: ['Categoría', 'Participación (%)', 'Monto Ejecutado (DOP)'],
        rows: dist.map((d) => [d.categoryName, `${d.percentage.toFixed(1)}%`, formatDOP(d.amount)]),
        totals: [{ label: 'Total Egresos por Categoría', value: total }],
      };
    }

    if (reportKind === 'mensual' || reportKind === 'anual') {
      const yr = Number(selectedYear) || 2026;
      const series = computeMonthlySeries(
        scopedTxs,
        yr,
        effectiveClubId === 'all' && accountFilter === 'all'
      );
      const filteredSeries =
        reportKind === 'mensual'
          ? series.filter((s) => s.monthKey === `${yr}-${selectedMonth}`)
          : series;
      const sumIn = filteredSeries.reduce((a, s) => a + s.ingresos, 0);
      const sumOut = filteredSeries.reduce((a, s) => a + s.egresos, 0);
      return {
        title:
          reportKind === 'mensual'
            ? `Informe Mensual (${yr}-${selectedMonth})`
            : `Informe Anual Consolidado (${yr})`,
        subtitle: 'Comportamiento de flujo financiero por período',
        columns: ['Período', 'Mes', 'Ingresos (DOP)', 'Egresos (DOP)', 'Resultado Neto'],
        rows: filteredSeries.map((s) => [
          s.monthKey,
          s.label,
          formatDOP(s.ingresos),
          formatDOP(s.egresos),
          formatDOP(s.balance),
        ]),
        totals: [
          { label: 'Total Ingresos del Período', value: sumIn },
          { label: 'Total Egresos del Período', value: sumOut },
          { label: 'Balance Neto del Período', value: sumIn - sumOut },
        ],
      };
    }

    if (reportKind === 'presupuestos') {
      const scopedBudgets =
        effectiveClubId === 'all' ? budgets : budgets.filter((b) => b.clubId === effectiveClubId);
      const metrics = scopedBudgets.map((b) => computeBudgetMetrics(b, transactions));
      const totalAlloc = metrics.reduce((a, m) => a + m.budget.allocatedAmount, 0);
      const totalExec = metrics.reduce((a, m) => a + m.executedAmount, 0);
      return {
        title: 'Informe de Ejecución Presupuestaria',
        subtitle: 'Comparación entre monto asignado y ejecutado',
        columns: ['Presupuesto', 'Club', 'Año', 'Asignado', 'Ejecutado', 'Disponible', '% Ejecución'],
        rows: metrics.map((m) => [
          m.budget.name,
          clubMap.get(m.budget.clubId) || m.budget.clubId,
          m.budget.fiscalYear,
          formatDOP(m.budget.allocatedAmount),
          formatDOP(m.executedAmount),
          formatDOP(m.remainingAmount),
          `${m.executionPercent.toFixed(1)}%`,
        ]),
        totals: [
          { label: 'Total Presupuestado', value: totalAlloc },
          { label: 'Total Ejecutado', value: totalExec },
          { label: 'Disponible Global', value: totalAlloc - totalExec },
        ],
      };
    }

    // Transferencias
    const scopedTransfers = transfers.filter((t) => {
      if (effectiveClubId !== 'all' && t.fromClubId !== effectiveClubId && t.toClubId !== effectiveClubId)
        return false;
      if (
        accountFilter !== 'all' &&
        normalizeAccountType(t.fromAccountType) !== accountFilter &&
        normalizeAccountType(t.toAccountType) !== accountFilter
      ) {
        return false;
      }
      if (dateFrom && t.date < dateFrom) return false;
      if (dateTo && t.date > dateTo) return false;
      return true;
    });
    const totalTrf = scopedTransfers.reduce((a, t) => a + t.amount, 0);
    return {
      title: 'Historial de Transferencias Internas',
      subtitle: 'Movimientos atómicos entre clubes y cuentas (Caja General / Caja Chica)',
      columns: ['Código', 'Fecha', 'Origen', 'Destino', 'Descripción', 'Responsable', 'Monto'],
      rows: scopedTransfers.map((t) => [
        t.transferCode,
        t.date,
        `${clubMap.get(t.fromClubId) || t.fromClubId} (${ACCOUNT_LABELS[normalizeAccountType(t.fromAccountType)]})`,
        `${clubMap.get(t.toClubId) || t.toClubId} (${ACCOUNT_LABELS[normalizeAccountType(t.toAccountType)]})`,
        t.description,
        t.createdByName,
        formatDOP(t.amount),
      ]),
      totals: [{ label: 'Total Transferido Interno', value: totalTrf }],
    };
  }, [
    reportKind,
    dateFrom,
    dateTo,
    selectedMonth,
    selectedYear,
    effectiveClubId,
    accountFilter,
    transactions,
    clubs,
    categories,
    budgets,
    transfers,
    clubMap,
  ]);

  const periodLabel =
    reportKind === 'mensual'
      ? `${selectedYear}-${selectedMonth}`
      : reportKind === 'anual'
      ? `Año ${selectedYear}`
      : `${dateFrom || 'Inicio'} a ${dateTo || 'Actualidad'}`;

  const handleExportPDF = () => {
    exportReportToPDF({
      ...builtReport,
      organization,
      clubFilterLabel: clubLabel,
      periodLabel,
      generatedBy: userRole.displayName,
      fileNameBase: `franconia_${reportKind}_${new Date().toISOString().slice(0, 10)}`,
    });
  };

  const handleExportExcel = () => {
    exportReportToExcel({
      ...builtReport,
      organization,
      clubFilterLabel: clubLabel,
      periodLabel,
      generatedBy: userRole.displayName,
      fileNameBase: `franconia_${reportKind}_${new Date().toISOString().slice(0, 10)}`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Panel de configuración del informe */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="sm:col-span-2">
            <label htmlFor="rep-kind" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Tipo de informe financiero
            </label>
            <select
              id="rep-kind"
              value={reportKind}
              onChange={(e) => setReportKind(e.target.value as ReportKind)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {REPORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-club" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Club / Alcance
            </label>
            <select
              id="rep-club"
              disabled={!permissions.canViewAllClubs}
              value={effectiveClubId}
              onChange={(e) => setClubId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
            >
              {permissions.canViewAllClubs && <option value="all">Todos (Consolidado)</option>}
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-account" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Cuenta
            </label>
            <select
              id="rep-account"
              disabled={reportKind === 'por_cuenta' || reportKind === 'presupuestos'}
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value as 'all' | AccountType)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
            >
              <option value="all">Todas las cuentas</option>
              <option value="caja_general">Caja General</option>
              <option value="caja_chica">Caja Chica</option>
            </select>
          </div>

          {reportKind === 'mensual' || reportKind === 'anual' ? (
            <>
              <div>
                <label htmlFor="rep-year" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Año
                </label>
                <input
                  id="rep-year"
                  type="number"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              {reportKind === 'mensual' && (
                <div>
                  <label htmlFor="rep-month" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Mes
                  </label>
                  <select
                    id="rep-month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                      <option key={m} value={m}>
                        Mes {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="rep-from" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Desde
                </label>
                <input
                  id="rep-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="rep-to" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Hasta
                </label>
                <input
                  id="rep-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Responsable de emisión: <strong className="text-slate-800 dark:text-slate-200">{userRole.displayName}</strong> · Encabezado institucional incluido
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#F5B841]" />
              Exportar PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              Exportar Excel (.xlsx)
            </button>
          </div>
        </div>
      </div>

      {/* Vista previa del informe */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-[#5B1823] bg-[#431019] dark:bg-[#360B13] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs text-[#F5B841] font-medium">
              {organization.churchName} · {organization.association}
            </p>
            <h2 className="text-lg font-semibold mt-0.5">{builtReport.title}</h2>
            <p className="text-xs text-rose-100/85">
              {builtReport.subtitle} · Alcance: {clubLabel} · Período: {periodLabel}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          {builtReport.rows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No hay registros disponibles para este informe en el período seleccionado.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {builtReport.columns.map((col) => (
                    <th key={col} className="py-3 px-4 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {builtReport.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2.5 px-4 ${
                          typeof cell === 'string' && cell.includes('RD$')
                            ? 'font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-6 justify-end">
          {builtReport.totals.map((t) => (
            <div key={t.label} className="text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.label}</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatDOP(t.value)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
