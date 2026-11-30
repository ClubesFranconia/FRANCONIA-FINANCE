import React, { useMemo, useState } from 'react';
import { ArrowRight, Info, Plus, RefreshCw } from 'lucide-react';
import {
  ACCOUNT_LABELS,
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
  const [modalOpen, setModalOpen] = useState(false);
  const [fromClubId, setFromClubId] = useState(
    permissions.canViewAllClubs ? 'ministerio-franconia' : permissions.assignedClubId
  );
  const [toClubId, setToClubId] = useState(
    clubs.find((c) => c.id !== fromClubId)?.id || 'conquistadores-javerim'
  );
  const [fromAccountType, setFromAccountType] = useState<AccountType>('caja_general');
  const [toAccountType, setToAccountType] = useState<AccountType>('caja_general');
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
    const defaultFrom = permissions.canViewAllClubs
      ? 'ministerio-franconia'
      : permissions.assignedClubId;
    setFromClubId(defaultFrom);
    setToClubId(
      permissions.canViewAllClubs
        ? clubs.find((c) => c.id !== defaultFrom)?.id || defaultFrom
        : defaultFrom
    );
    setFromAccountType('caja_general');
    setToAccountType(permissions.canViewAllClubs ? 'caja_general' : 'caja_chica');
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
      permissions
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
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            <p className="font-semibold text-slate-900 text-sm mb-0.5">
              Operaciones atómicas entre clubes y cuentas (Caja General / Caja Chica)
            </p>
            <p>
              Cada transferencia registra automáticamente una salida en la cuenta de origen y una entrada en la de destino, ya sea entre distintos clubes o para reponer Caja Chica desde Caja General dentro de la misma entidad, sin duplicar el balance consolidado.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-xs text-slate-500">Total transferido</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900">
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
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {transfers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Aún no se han registrado transferencias internas entre clubes o cuentas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">ID Transferencia</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Origen → Destino</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4 text-right">Monto (DOP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {transfers.map((trf) => {
                  const fromAccLabel = ACCOUNT_LABELS[normalizeAccountType(trf.fromAccountType)];
                  const toAccLabel = ACCOUNT_LABELS[normalizeAccountType(trf.toAccountType)];
                  return (
                    <tr key={trf.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                        {trf.transferCode}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {trf.date}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-900">
                            {clubMap.get(trf.fromClubId) || trf.fromClubId}{' '}
                            <span className="text-slate-500 font-normal">({fromAccLabel})</span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span className="font-medium text-slate-900">
                            {clubMap.get(trf.toClubId) || trf.toClubId}{' '}
                            <span className="text-slate-500 font-normal">({toAccLabel})</span>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{trf.description}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {trf.createdByName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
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
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trf-modal-title"
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 my-8"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-4">
              <div>
                <h2 id="trf-modal-title" className="text-lg font-semibold text-slate-900">
                  Registrar Transferencia Interna
                </h2>
                <p className="text-xs text-slate-500">
                  Entre entidades del Ministerio o entre Caja General y Caja Chica
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Cancelar
              </button>
            </div>

            {errorMsg && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <div className="mb-4 flex items-center justify-between gap-3 p-3 rounded-lg bg-amber-50/70 border border-amber-200/80">
              <p className="text-xs text-amber-950">
                ¿Necesitas fondear o reponer efectivo menor?
              </p>
              <button
                type="button"
                onClick={handleReplenishPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5B1823] bg-white border border-amber-300 rounded-lg hover:bg-amber-50 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reposición de Caja Chica
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-from" className="block text-xs font-medium text-slate-700 mb-1">
                    Club de origen *
                  </label>
                  <select
                    id="trf-from"
                    disabled={!permissions.canViewAllClubs}
                    value={fromClubId}
                    onChange={(e) => setFromClubId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-from-acc" className="block text-xs font-medium text-slate-700 mb-1">
                    Cuenta de origen *
                  </label>
                  <select
                    id="trf-from-acc"
                    value={fromAccountType}
                    onChange={(e) => setFromAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="caja_general">Caja General</option>
                    <option value="caja_chica">Caja Chica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-to" className="block text-xs font-medium text-slate-700 mb-1">
                    Club de destino *
                  </label>
                  <select
                    id="trf-to"
                    value={toClubId}
                    onChange={(e) => setToClubId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-to-acc" className="block text-xs font-medium text-slate-700 mb-1">
                    Cuenta de destino *
                  </label>
                  <select
                    id="trf-to-acc"
                    value={toAccountType}
                    onChange={(e) => setToAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="caja_general">Caja General</option>
                    <option value="caja_chica">Caja Chica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trf-amount" className="block text-xs font-medium text-slate-700 mb-1">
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
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="trf-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Fecha *
                  </label>
                  <input
                    id="trf-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="trf-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción / Propósito *
                </label>
                <textarea
                  id="trf-desc"
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Reposición de Caja Chica o aporte del Ministerio..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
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
