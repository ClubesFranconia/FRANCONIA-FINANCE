import React, { useMemo, useState } from 'react';
import { ArrowRight, Info, Plus, RefreshCw } from 'lucide-react';
import {
  ACCOUNT_LABELS,
  PARENT_ENTITY_ID,
  formatDOP,
  normalizeAccountType,
  validateTransferInput,
} from '../lib/accounting';
import type {
  AccountingPeriod,
  AccountType,
  Club,
  RolePermissions,
  Transfer,
} from '../types/finance';

interface TransfersViewProps {
  clubs: Club[];
  transfers: Transfer[];
  periods: AccountingPeriod[];
  permissions: RolePermissions;
  onCreateTransfer: (payload: {
    fromClubId: string;
    fromClubName: string;
    toClubId: string;
    toClubName: string;
    fromAccountType: AccountType;
    toAccountType: AccountType;
    amount: number;
    date: string;
    description: string;
  }) => Promise<void>;
}

export const TransfersView: React.FC<TransfersViewProps> = ({
  clubs,
  transfers,
  periods,
  permissions,
  onCreateTransfer,
}) => {
  const parentEntity = useMemo(
    () => clubs.find((c) => c.isParentEntity) || clubs.find((c) => c.id === PARENT_ENTITY_ID),
    [clubs]
  );
  const parentEntityId = parentEntity?.id || PARENT_ENTITY_ID;

  const allowedSourceClubs = useMemo(() => {
    if (permissions.canTransferBetweenClubs) return clubs;
    const own = clubs.filter((c) => c.id === permissions.assignedClubId);
    return own.length > 0 ? own : clubs.slice(0, 1);
  }, [clubs, permissions.assignedClubId, permissions.canTransferBetweenClubs]);

  const allowedDestinationClubs = useMemo(() => {
    if (permissions.canTransferBetweenClubs) return clubs;
    return clubs.filter((c) => c.id === permissions.assignedClubId || c.id === parentEntityId);
  }, [clubs, parentEntityId, permissions.assignedClubId, permissions.canTransferBetweenClubs]);

  const [modalOpen, setModalOpen] = useState(false);
  const [fromClubId, setFromClubId] = useState(
    permissions.canTransferBetweenClubs ? parentEntityId : permissions.assignedClubId
  );
  const [toClubId, setToClubId] = useState(
    permissions.canTransferBetweenClubs
      ? clubs.find((c) => c.id !== parentEntityId)?.id || parentEntityId
      : permissions.assignedClubId
  );
  const [fromAccountType, setFromAccountType] = useState<AccountType>('caja_general');
  const [toAccountType, setToAccountType] = useState<AccountType>(
    permissions.canTransferBetweenClubs ? 'caja_general' : 'caja_chica'
  );
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const totalTransferred = useMemo(
    () =>
      transfers
        .filter((t) => t.status === 'confirmado')
        .reduce((acc, t) => acc + t.amount, 0),
    [transfers]
  );

  const handleOpen = () => {
    setErrorMsg(null);
    const defaultFrom = permissions.canTransferBetweenClubs
      ? parentEntityId
      : permissions.assignedClubId;
    setFromClubId(defaultFrom);
    setToClubId(
      permissions.canTransferBetweenClubs
        ? clubs.find((c) => c.id !== defaultFrom)?.id || defaultFrom
        : defaultFrom
    );
    setFromAccountType('caja_general');
    setToAccountType(permissions.canTransferBetweenClubs ? 'caja_general' : 'caja_chica');
    setAmountStr('');
    setDate(new Date().toISOString().slice(0, 10));
    setDescription('');
    setModalOpen(true);
  };

  const handleReplenishPreset = () => {
    setErrorMsg(null);
    setToClubId(fromClubId);
    setFromAccountType('caja_general');
    setToAccountType('caja_chica');
    if (!description.trim()) {
      setDescription('Reposición de Caja Chica');
    }
  };

  const handleDestinationChange = (nextToClubId: string) => {
    setToClubId(nextToClubId);
    if (nextToClubId === fromClubId && toAccountType === fromAccountType) {
      setToAccountType(fromAccountType === 'caja_general' ? 'caja_chica' : 'caja_general');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const amount = Number(amountStr);
    const check = validateTransferInput(
      {
        fromClubId,
        toClubId,
        fromAccountType,
        toAccountType,
        amount,
        date,
        description,
      },
      periods,
      permissions,
      parentEntityId
    );
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }

    setSubmitting(true);
    try {
      await onCreateTransfer({
        fromClubId,
        fromClubName: clubMap.get(fromClubId) || fromClubId,
        toClubId,
        toClubName: clubMap.get(toClubId) || toClubId,
        fromAccountType,
        toAccountType,
        amount,
        date,
        description,
      });
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar transferencia.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Regla contable explicada + CTA */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-amber-700 dark:text-[#F5B841] shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm mb-0.5">
              {permissions.canTransferBetweenClubs
                ? 'Operaciones atómicas entre clubes y cuentas (Caja General / Caja Chica)'
                : 'Transferencias entre tus cuentas (Caja General / Caja Chica) y aportes al Ministerio'}
            </p>
            <p>
              {permissions.canTransferBetweenClubs
                ? 'Cada transferencia registra automáticamente una salida en la cuenta de origen y una entrada en la de destino, ya sea entre distintos clubes o para reponer Caja Chica desde Caja General dentro de la misma entidad, sin duplicar el balance consolidado.'
                : 'Puedes mover fondos entre tu Caja General y tu Caja Chica o transferir hacia el Ministerio de Clubes Franconia. Las transferencias entre distintos clubes están reservadas exclusivamente al Administrador general.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total transferido</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatDOP(totalTransferred)}
            </p>
          </div>
          {permissions.canCreateTransfer && (
            <button
              type="button"
              onClick={handleOpen}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#5B1823] text-white text-sm font-semibold rounded-lg hover:bg-[#431019] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#F5B841]" />
              Nueva Transferencia
            </button>
          )}
        </div>
      </div>

      {/* Tabla */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {transfers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Aún no se han registrado transferencias internas entre clubes o cuentas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">ID Transferencia</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Origen → Destino</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4 text-right">Monto (DOP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {transfers.map((trf) => {
                  const fromAccLabel = ACCOUNT_LABELS[normalizeAccountType(trf.fromAccountType)];
                  const toAccLabel = ACCOUNT_LABELS[normalizeAccountType(trf.toAccountType)];
                  return (
                    <tr key={trf.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {trf.transferCode}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {trf.date}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {clubMap.get(trf.fromClubId) || trf.fromClubId}{' '}
                            <span className="text-slate-500 dark:text-slate-400 font-normal">({fromAccLabel})</span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-700 dark:text-[#F5B841] shrink-0" />
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {clubMap.get(trf.toClubId) || trf.toClubId}{' '}
                            <span className="text-slate-500 dark:text-slate-400 font-normal">({toAccLabel})</span>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{trf.description}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {trf.createdByName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatDOP(trf.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Transferencia */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trf-modal-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 my-8 shadow-xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div>
                <h2 id="trf-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Registrar Transferencia Interna
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {permissions.canTransferBetweenClubs
                    ? 'Entre entidades del Ministerio o entre Caja General y Caja Chica'
                    : 'Solo entre tus propias cuentas o hacia el Ministerio de Clubes Franconia'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            {errorMsg && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="mb-4 flex items-center justify-between gap-3 p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60">
              <p className="text-xs text-amber-950 dark:text-amber-200">
                ¿Necesitas fondear o reponer efectivo menor?
              </p>
              <button
                type="button"
                onClick={handleReplenishPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5B1823] dark:text-[#F5B841] bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg hover:bg-amber-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reposición de Caja Chica
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-from" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Club de origen *
                  </label>
                  <select
                    id="trf-from"
                    disabled={!permissions.canTransferBetweenClubs}
                    value={fromClubId}
                    onChange={(e) => setFromClubId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
                  >
                    {allowedSourceClubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-from-acc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cuenta de origen *
                  </label>
                  <select
                    id="trf-from-acc"
                    value={fromAccountType}
                    onChange={(e) => setFromAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="caja_general">Caja General</option>
                    <option value="caja_chica">Caja Chica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-to" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Club de destino *
                  </label>
                  <select
                    id="trf-to"
                    disabled={!permissions.canTransferBetweenClubs && allowedDestinationClubs.length <= 1}
                    value={toClubId}
                    onChange={(e) => handleDestinationChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
                  >
                    {allowedDestinationClubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-to-acc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cuenta de destino *
                  </label>
                  <select
                    id="trf-to-acc"
                    value={toAccountType}
                    onChange={(e) => setToAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="caja_general">Caja General</option>
                    <option value="caja_chica">Caja Chica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Monto (RD$) *
                  </label>
                  <input
                    id="trf-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>
                <div>
                  <label htmlFor="trf-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Fecha *
                  </label>
                  <input
                    id="trf-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="trf-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Descripción / Propósito *
                </label>
                <textarea
                  id="trf-desc"
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Reposición de Caja Chica o aporte del Ministerio..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#5B1823] rounded-lg hover:bg-[#431019] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Procesando...' : 'Ejecutar Transferencia'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
