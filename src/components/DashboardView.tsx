import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FilterX } from 'lucide-react';
import {
  ACCOUNT_LABELS,
  computeAccountBalances,
  computeClubBalances,
  computeExpenseByCategory,
  computeFinancialSummary,
  computeMonthlySeries,
  filterTransactions,
  formatDOP,
  normalizeAccountType,
} from '../lib/accounting';
import type {
  AccountType,
  Club,
  DashboardFilters,
  RolePermissions,
  Transaction,
  TransactionCategory,
} from '../types/finance';

interface DashboardViewProps {
  clubs: Club[];
  categories: TransactionCategory[];
  transactions: Transaction[];
  filters: DashboardFilters;
  onFiltersChange: (next: DashboardFilters) => void;
  permissions: RolePermissions;
  isDark?: boolean;
  onNavigateClub: (clubId: string) => void;
}

const LIGHT_CHART_COLORS = ['#5B1823', '#E59F25', '#B91C1C', '#1E3A8A', '#881337', '#475569'];
const DARK_CHART_COLORS = ['#B9384F', '#F5B841', '#EF4444', '#60A5FA', '#FB7185', '#94A3B8'];

const MONTH_OPTIONS = [
  { value: 'all', label: 'Todos los meses' },
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  clubs,
  categories,
  transactions,
  filters,
  onFiltersChange,
  permissions,
  isDark = false,
  onNavigateClub,
}) => {
  const chartColors = isDark ? DARK_CHART_COLORS : LIGHT_CHART_COLORS;

  const referenceMonthKey = useMemo(() => {
    const now = new Date();
    const yr = filters.year !== 'all' ? filters.year : String(now.getFullYear());
    const mo = filters.month !== 'all' ? filters.month : String(now.getMonth() + 1).padStart(2, '0');
    return `${yr}-${mo}`;
  }, [filters.month, filters.year]);

  const effectiveFilters = useMemo<DashboardFilters>(() => {
    if (!permissions.canViewAllClubs && permissions.assignedClubId) {
      return { ...filters, clubId: permissions.assignedClubId };
    }
    return filters;
  }, [filters, permissions]);

  const isFullyConsolidated =
    effectiveFilters.clubId === 'all' &&
    (!effectiveFilters.accountType || effectiveFilters.accountType === 'all');

  const summary = useMemo(
    () => computeFinancialSummary(transactions, effectiveFilters, referenceMonthKey),
    [transactions, effectiveFilters, referenceMonthKey]
  );

  const accountSummary = useMemo(
    () => computeAccountBalances(transactions, effectiveFilters),
    [transactions, effectiveFilters]
  );

  const scopedTxs = useMemo(
    () => filterTransactions(transactions, effectiveFilters),
    [transactions, effectiveFilters]
  );

  const selectedYearNum = useMemo(() => {
    return effectiveFilters.year !== 'all' ? Number(effectiveFilters.year) : new Date().getFullYear();
  }, [effectiveFilters.year]);

  const monthlySeries = useMemo(
    () =>
      computeMonthlySeries(
        scopedTxs,
        selectedYearNum,
        isFullyConsolidated
      ),
    [scopedTxs, selectedYearNum, isFullyConsolidated]
  );

  const expenseDistribution = useMemo(
    () => computeExpenseByCategory(scopedTxs, categories, !isFullyConsolidated),
    [scopedTxs, categories, isFullyConsolidated]
  );

  const clubBalances = useMemo(() => {
    const visibleClubs = permissions.canViewAllClubs
      ? clubs
      : clubs.filter((c) => c.id === permissions.assignedClubId);
    return computeClubBalances(visibleClubs, transactions);
  }, [clubs, transactions, permissions]);

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.shortName);
    return m;
  }, [clubs]);

  const availableYears = useMemo(() => {
    const set = new Set<string>(['2026']);
    for (const tx of transactions) {
      set.add(tx.date.slice(0, 4));
    }
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const resetFilters = () => {
    onFiltersChange({
      dateFrom: '',
      dateTo: '',
      month: 'all',
      year: String(selectedYearNum),
      clubId: permissions.canViewAllClubs ? 'all' : permissions.assignedClubId,
      categoryId: 'all',
      accountType: 'all',
    });
  };

  return (
    <div className="space-y-6">
      {/* Filtros del Dashboard */}
      <section aria-label="Filtros financieros" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="dash-club" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Club / Entidad
            </label>
            <select
              id="dash-club"
              disabled={!permissions.canViewAllClubs}
              value={effectiveFilters.clubId}
              onChange={(e) => onFiltersChange({ ...filters, clubId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
            >
              {permissions.canViewAllClubs && <option value="all">Consolidado Ministerio (Todos)</option>}
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-account" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Cuenta
            </label>
            <select
              id="dash-account"
              value={effectiveFilters.accountType || 'all'}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  accountType: e.target.value as 'all' | AccountType,
                })
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="all">Todas las cuentas</option>
              <option value="caja_general">Caja General</option>
              <option value="caja_chica">Caja Chica</option>
            </select>
          </div>

          <div>
            <label htmlFor="dash-year" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Año fiscal
            </label>
            <select
              id="dash-year"
              value={filters.year}
              onChange={(e) => onFiltersChange({ ...filters, year: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="all">Todos los años</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-month" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Mes
            </label>
            <select
              id="dash-month"
              value={filters.month}
              onChange={(e) => onFiltersChange({ ...filters, month: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-category" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Categoría
            </label>
            <select
              id="dash-category"
              value={filters.categoryId}
              onChange={(e) => onFiltersChange({ ...filters, categoryId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type === 'ingreso' ? 'Ingreso' : 'Egreso'})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="dash-from" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Desde / Hasta
            </label>
            <div className="flex gap-2">
              <input
                id="dash-from"
                type="date"
                aria-label="Fecha desde"
                value={filters.dateFrom}
                onChange={(e) => onFiltersChange({ ...filters, dateFrom: e.target.value })}
                className="w-1/2 px-2.5 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="date"
                aria-label="Fecha hasta"
                value={filters.dateTo}
                onChange={(e) => onFiltersChange({ ...filters, dateTo: e.target.value })}
                className="w-1/2 px-2.5 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={resetFilters}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <FilterX className="w-4 h-4" />
              Restablecer
            </button>
          </div>
        </div>
      </section>

      {/* Tarjetas KPI Principales (6 métricas solicitadas) */}
      <section aria-label="Indicadores financieros clave" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-[#431019] dark:bg-[#360B13] text-white border border-[#5B1823] dark:border-[#6A1D2B] rounded-xl p-5">
          <p className="text-xs text-[#F5B841] font-medium mb-1.5">Balance general</p>
          <p className="text-2xl font-bold font-mono tabular-nums tracking-tight whitespace-nowrap">
            {formatDOP(summary.netBalance)}
          </p>
          <p className="text-xs text-rose-200/85 mt-1.5">
            {isFullyConsolidated
              ? 'Consolidado neto (sin duplicidad interna)'
              : effectiveFilters.accountType && effectiveFilters.accountType !== 'all'
              ? `Saldo neto en ${ACCOUNT_LABELS[effectiveFilters.accountType]}`
              : 'Saldo neto del club'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-1.5">Total de ingresos</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            {formatDOP(summary.totalIncome)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Movimientos confirmados</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-1.5">Total de egresos</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400 whitespace-nowrap">
            {formatDOP(summary.totalExpense)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Gastos confirmados</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-1.5">Balance disponible</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {formatDOP(summary.availableBalance)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {summary.confirmedCount} activos · {summary.voidedCount} anulados
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-1.5">Ingresos del mes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            {formatDOP(summary.monthlyIncome)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Período {referenceMonthKey}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-1.5">Egresos del mes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400 whitespace-nowrap">
            {formatDOP(summary.monthlyExpense)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Período {referenceMonthKey}</p>
        </div>
      </section>

      {/* Cuentas de Tesorería: Caja General y Caja Chica */}
      <section aria-label="Cuentas de tesorería" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5B1823] dark:text-[#F5B841]">
              Caja General
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Fondos principales, cuotas, ofrendas y transferencias mayores
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums mt-2">
              +{formatDOP(accountSummary.cajaGeneralIncome)} · -{formatDOP(accountSummary.cajaGeneralExpense)} · {accountSummary.cajaGeneralCount} movs.
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">Saldo actual</p>
            <p
              className={`text-xl font-bold font-mono tabular-nums whitespace-nowrap ${
                accountSummary.cajaGeneralBalance >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatDOP(accountSummary.cajaGeneralBalance)}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-700/50 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-[#F5B841]">
              Caja Chica
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Efectivo menor operativo y reposiciones desde Caja General
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums mt-2">
              +{formatDOP(accountSummary.cajaChicaIncome)} · -{formatDOP(accountSummary.cajaChicaExpense)} · {accountSummary.cajaChicaCount} movs.
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">Saldo actual</p>
            <p
              className={`text-xl font-bold font-mono tabular-nums whitespace-nowrap ${
                accountSummary.cajaChicaBalance >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatDOP(accountSummary.cajaChicaBalance)}
            </p>
          </div>
        </div>
      </section>

      {/* Gráficos Interactivos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Comparación mensual de ingresos y egresos ({selectedYearNum})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Valores expresados en Pesos Dominicanos (DOP / RD$)
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#E2E8F0'} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: isDark ? '#94A3B8' : '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `RD$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  formatter={(value) => formatDOP(Number(value ?? 0))}
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderRadius: '8px',
                    border: isDark ? '1px solid #334155' : '1px solid #E2E8F0',
                    color: isDark ? '#F1F5F9' : '#0F172A',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: isDark ? '#F1F5F9' : '#0F172A' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: isDark ? '#CBD5E1' : '#334155' }} />
                <Bar
                  dataKey="ingresos"
                  name="Ingresos"
                  fill={isDark ? '#B9384F' : '#5B1823'}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="egresos"
                  name="Egresos"
                  fill={isDark ? '#F5B841' : '#E59F25'}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Distribución de gastos por categoría
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Proporción de egresos confirmados según filtro activo
          </p>
          {expenseDistribution.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              No hay egresos registrados para el filtro seleccionado.
            </div>
          ) : (
            <>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseDistribution}
                      dataKey="amount"
                      nameKey="categoryName"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={74}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {expenseDistribution.map((entry, idx) => (
                        <Cell key={entry.categoryId} fill={chartColors[idx % chartColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatDOP(Number(value ?? 0))}
                      contentStyle={{
                        backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                        borderRadius: '8px',
                        border: isDark ? '1px solid #334155' : '1px solid #E2E8F0',
                        color: isDark ? '#F1F5F9' : '#0F172A',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: isDark ? '#F1F5F9' : '#0F172A' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1.5 text-xs">
                {expenseDistribution.slice(0, 5).map((item, idx) => (
                  <li key={item.categoryId} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: chartColors[idx % chartColors.length] }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.categoryName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium shrink-0">
                      {item.percentage.toFixed(1)}% · {formatDOP(item.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {/* Estado Financiero Individual de cada Club + Últimos Movimientos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Estado financiero por entidad y club
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Incluye ingresos propios, egresos y transferencias internas recibidas/enviadas
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {clubBalances.map((cb) => (
              <div key={cb.club.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigateClub(cb.club.id)}
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-amber-700 dark:hover:text-[#F5B841] text-left truncate block cursor-pointer"
                  >
                    {cb.club.name}
                  </button>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    +{formatDOP(cb.income + cb.transfersIn)} · -{formatDOP(cb.expense + cb.transfersOut)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    Caja Gral: {formatDOP(cb.cajaGeneralBalance)} · Caja Chica: {formatDOP(cb.cajaChicaBalance)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-sm font-bold font-mono tabular-nums ${
                      cb.balance >= 0 ? 'text-slate-900 dark:text-slate-100' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {formatDOP(cb.balance)}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">{cb.transactionCount} movs.</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Últimos movimientos registrados
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Historial reciente de ingresos, egresos y transferencias internas
          </p>

          {scopedTxs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              No hay movimientos que coincidan con los filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">Registro</th>
                    <th className="py-2 pr-3">Concepto</th>
                    <th className="py-2 pr-3">Club</th>
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {scopedTxs.slice(0, 8).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 pr-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {tx.recordNumber}
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                          {tx.concept}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                          {tx.categoryName} · {ACCOUNT_LABELS[normalizeAccountType(tx.accountType)]} ·{' '}
                          {tx.status === 'anulado' ? 'Anulado' : 'Confirmado'}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {clubMap.get(tx.clubId) || tx.clubId}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          tx.status === 'anulado'
                            ? 'text-slate-400 dark:text-slate-500 line-through'
                            : tx.type === 'ingreso'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {tx.type === 'ingreso' ? '+' : '-'}
                        {formatDOP(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
