import React, { useMemo, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import { ROLE_LABELS, formatDateTimeSantoDomingo } from '../lib/accounting';
import type { AuditLog, Club, RoleType } from '../types/finance';

interface AuditViewProps {
  auditLogs: AuditLog[];
  clubs: Club[];
}

export const AuditView: React.FC<AuditViewProps> = ({ auditLogs, clubs }) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.shortName);
    return m;
  }, [clubs]);

  const actionTypes = useMemo(() => {
    const set = new Set<string>();
    for (const l of auditLogs) set.add(l.action);
    return Array.from(set).sort();
  }, [auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (actionFilter !== 'all' && l.action !== actionFilter) return false;
      if (q) {
        const hay = `${l.action} ${l.summary} ${l.actorName} ${l.entityId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, search, actionFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-slate-700 dark:text-[#F5B841] mt-0.5 shrink-0" />
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Bitácora Inmutable de Auditoría y Seguridad
            </p>
            <p>
              Todos los movimientos, anulaciones con reverso, transferencias, cambios de rol y cierres contables quedan registrados con usuario y marca temporal.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <label htmlFor="aud-search" className="sr-only">
              Buscar en auditoría
            </label>
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="aud-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar acción o usuario..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950"
            />
          </div>

          <select
            aria-label="Filtrar por tipo de acción"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="all">Todas las acciones</option>
            {actionTypes.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No se encontraron registros de auditoría para los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Fecha y Hora (RD)</th>
                  <th className="py-3 px-4">Acción</th>
                  <th className="py-3 px-4">Club</th>
                  <th className="py-3 px-4">Detalle y Trazabilidad</th>
                  <th className="py-3 px-4">Usuario Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTimeSantoDomingo(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {clubMap.get(log.clubId) || log.clubId}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{log.summary}</p>
                      {(log.beforeSummary || log.afterSummary) && (
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {log.beforeSummary ? `Antes: ${log.beforeSummary}` : ''}
                          {log.beforeSummary && log.afterSummary ? ' · ' : ''}
                          {log.afterSummary ? `Después: ${log.afterSummary}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{log.actorName}</p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {ROLE_LABELS[log.actorRole as RoleType] || log.actorRole}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
