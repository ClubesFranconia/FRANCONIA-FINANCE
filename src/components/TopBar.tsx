import React, { useState } from 'react';
import { Bell, LogOut, Menu, Search, X } from 'lucide-react';
import { ROLE_LABELS, formatDateTimeSantoDomingo, formatDOP } from '../lib/accounting';
import type { AppNotification, NavSection, Transaction, UserRoleRecord } from '../types/finance';

interface TopBarProps {
  activeSection: NavSection;
  userRole: UserRoleRecord;
  isDemoMode: boolean;
  globalSearch: string;
  onGlobalSearchChange: (value: string) => void;
  searchResults: Transaction[];
  onSelectSearchResult: (tx: Transaction) => void;
  notifications: AppNotification[];
  onSignOut: () => void;
  onOpenMobileMenu: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard Ejecutivo',
  ingresos: 'Gestión de Ingresos',
  egresos: 'Gestión de Egresos',
  transferencias: 'Transferencias entre Clubes',
  presupuestos: 'Control de Presupuestos',
  informes: 'Informes Financieros',
  clubes: 'Estructura de Clubes',
  usuarios: 'Usuarios y Permisos',
  auditoria: 'Auditoría y Trazabilidad',
  configuracion: 'Configuración y Cierres',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  userRole,
  isDemoMode,
  globalSearch,
  onGlobalSearchChange,
  searchResults,
  onSelectSearchResult,
  notifications,
  onSignOut,
  onOpenMobileMenu,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
      <div className="flex items-center justify-between gap-4">
        {/* Left: mobile menu + current section title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menú lateral"
            className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              {SECTION_TITLES[activeSection]}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {isDemoMode
                ? 'Modo Demostración · Datos ficticios aislados'
                : 'Registro contable persistente · America/Santo_Domingo'}
            </p>
          </div>
        </div>

        {/* Center/Right: Global Search + Notifications + User */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="relative hidden md:block w-72">
            <label htmlFor="global-tx-search" className="sr-only">
              Buscar transacciones globalmente
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="global-tx-search"
              type="search"
              value={globalSearch}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              placeholder="Buscar movimiento o código..."
              className="w-full pl-9 pr-8 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#5B1823] focus:bg-white transition-colors"
            />
            {globalSearch && (
              <button
                type="button"
                aria-label="Limpiar búsqueda global"
                onClick={() => onGlobalSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Live Global Search Dropdown */}
            {globalSearch.trim().length >= 2 && (
              <div className="absolute right-0 mt-1.5 w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 max-h-80 overflow-y-auto">
                <div className="px-3.5 py-2 border-b border-slate-100 text-xs font-medium text-slate-500">
                  Resultados globales ({searchResults.length})
                </div>
                {searchResults.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    No se encontraron movimientos que coincidan con &ldquo;{globalSearch}&rdquo;.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {searchResults.slice(0, 8).map((tx) => (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSearchResult(tx);
                            onGlobalSearchChange('');
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 truncate">
                              {tx.concept}
                            </p>
                            <p className="text-xs text-slate-500 font-mono truncate">
                              {tx.recordNumber} · {tx.date} · {tx.counterparty}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                              tx.type === 'ingreso' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {tx.type === 'ingreso' ? '+' : '-'}
                            {formatDOP(tx.amount)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Notifications button & dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label={`Notificaciones (${notifications.length})`}
              aria-expanded={notifOpen}
              className="relative p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {notifications.length > 0 && (
                <span className="sr-only">{notifications.length} notificaciones</span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200">
                  <span className="text-xs font-semibold text-slate-900">
                    Notificaciones de Actividad ({notifications.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      No hay notificaciones nuevas en este momento.
                    </p>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <div key={n.id} className="p-3.5 text-xs">
                        <p
                          className={`font-semibold mb-0.5 ${
                            n.severity === 'alert'
                              ? 'text-red-700'
                              : n.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {n.title}
                        </p>
                        <p className="text-slate-600 leading-relaxed">{n.message}</p>
                        <p className="text-slate-400 mt-1">
                          {formatDateTimeSantoDomingo(n.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User summary & Sign out */}
          <div className="flex items-center gap-3 pl-3 border-l border-slate-200">
            <div className="hidden sm:block text-right min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate max-w-[160px]">
                {userRole.displayName}
              </p>
              <p className="text-xs text-slate-500 truncate max-w-[160px]">
                {ROLE_LABELS[userRole.role]}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Cerrar sesión"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
