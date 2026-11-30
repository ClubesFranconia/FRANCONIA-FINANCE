import React, { useMemo } from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import { computeClubBalances, formatDOP } from '../lib/accounting';
import type { Club, RolePermissions, Transaction } from '../types/finance';

interface ClubsViewProps {
  clubs: Club[];
  transactions: Transaction[];
  permissions: RolePermissions;
  onInspectClubInDashboard: (clubId: string) => void;
}

export const ClubsView: React.FC<ClubsViewProps> = ({
  clubs,
  transactions,
  permissions,
  onInspectClubInDashboard,
}) => {
  const balances = useMemo(() => {
    const visible = permissions.canViewAllClubs
      ? clubs
      : clubs.filter((c) => c.id === permissions.assignedClubId);
    return computeClubBalances(visible, transactions);
  }, [clubs, transactions, permissions]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Jerarquía Organizacional — Ministerio de Clubes Franconia
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          El nivel ministerial consolida las finanzas de Aventureros, Conquistadores y Guías Mayores manteniendo registros separados por club.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {balances.map((item) => (
          <article
            key={item.club.id}
            className={`rounded-xl p-5 border ${
              item.club.isParentEntity
                ? 'bg-[#431019] dark:bg-[#360B13] text-white border-[#5B1823] dark:border-[#6A1D2B]'
                : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    item.club.isParentEntity
                      ? 'bg-[#5B1823] text-[#F5B841]'
                      : 'bg-rose-50 dark:bg-[#5B1823]/40 text-[#5B1823] dark:text-[#F5B841]'
                  }`}
                >
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <p
                    className={`text-xs font-medium ${
                      item.club.isParentEntity ? 'text-[#F5B841]' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.club.isParentEntity ? 'Entidad Administrativa Superior' : 'Club Local'}
                  </p>
                  <h3 className="text-base font-semibold">{item.club.name}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onInspectClubInDashboard(item.club.id)}
                className={`inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg border cursor-pointer ${
                  item.club.isParentEntity
                    ? 'border-[#E59F25]/40 text-rose-50 hover:bg-[#5B1823]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Ver balance
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              className={`grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y text-xs ${
                item.club.isParentEntity ? 'border-[#5B1823]' : 'border-slate-100 dark:border-slate-800'
              }`}
            >
              <div>
                <p className={item.club.isParentEntity ? 'text-rose-200/80' : 'text-slate-500 dark:text-slate-400'}>
                  Ingresos
                </p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">
                  {formatDOP(item.income)}
                </p>
              </div>
              <div>
                <p className={item.club.isParentEntity ? 'text-rose-200/80' : 'text-slate-500 dark:text-slate-400'}>
                  Egresos
                </p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">
                  {formatDOP(item.expense)}
                </p>
              </div>
              <div>
                <p className={item.club.isParentEntity ? 'text-rose-200/80' : 'text-slate-500 dark:text-slate-400'}>
                  Transf. Netas
                </p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">
                  {formatDOP(item.transfersIn - item.transfersOut)}
                </p>
              </div>
              <div>
                <p className={item.club.isParentEntity ? 'text-[#F5B841]' : 'text-slate-500 dark:text-slate-400'}>
                  Saldo Actual
                </p>
                <p className="font-mono font-bold tabular-nums mt-0.5">
                  {formatDOP(item.balance)}
                </p>
              </div>
            </div>

            <div
              className={`mt-3 pt-2.5 flex flex-wrap justify-between gap-2 text-xs font-mono tabular-nums ${
                item.club.isParentEntity ? 'text-rose-100' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <span>Caja General: {formatDOP(item.cajaGeneralBalance)}</span>
              <span>Caja Chica: {formatDOP(item.cajaChicaBalance)}</span>
            </div>

            <div
              className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs ${
                item.club.isParentEntity ? 'text-rose-100/85' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span>Dirección: {item.club.directorName || 'Por asignar'}</span>
              <span>·</span>
              <span>Tesorería: {item.club.treasurerName || 'Por asignar'}</span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
