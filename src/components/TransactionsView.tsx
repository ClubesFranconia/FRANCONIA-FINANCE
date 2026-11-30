import React, { useMemo, useState } from 'react';
import { Ban, Eye, FileText, Plus, Search, Upload } from 'lucide-react';
import {
  ACCOUNT_LABELS,
  PAYMENT_METHOD_LABELS,
  formatDateTimeSantoDomingo,
  formatDOP,
  isPeriodClosed,
  normalizeAccountType,
  validateTransactionInput,
} from '../lib/accounting';
import type {
  AccountingPeriod,
  AccountType,
  AttachmentRecord,
  Club,
  PaymentMethod,
  RolePermissions,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '../types/finance';

interface TransactionsViewProps {
  mode: TransactionType;
  clubs: Club[];
  categories: TransactionCategory[];
  transactions: Transaction[];
  periods: AccountingPeriod[];
  permissions: RolePermissions;
  onCreateTransaction: (payload: {
    type: TransactionType;
    concept: string;
    description: string;
    amount: number;
    date: string;
    clubId: string;
    categoryId: string;
    categoryName: string;
    counterparty: string;
    paymentMethod: PaymentMethod;
    accountType?: AccountType;
    notes: string;
    allowClosedPeriodOverride?: boolean;
    attachment?: { fileName: string; mimeType: string; sizeBytes: number; previewData?: string };
  }) => Promise<void>;
  onVoidTransaction: (tx: Transaction, reason: string) => Promise<void>;
  onFetchAttachment: (attachmentId: string) => Promise<AttachmentRecord | null>;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  mode,
  clubs,
  categories,
  transactions,
  periods,
  permissions,
  onCreateTransaction,
  onVoidTransaction,
  onFetchAttachment,
}) => {
  const isIncome = mode === 'ingreso';
  const modeLabel = isIncome ? 'Ingreso' : 'Egreso';
  const modePlural = isIncome ? 'Ingresos' : 'Egresos';

  const [search, setSearch] = useState('');
  const [clubFilter, setClubFilter] = useState(
    permissions.canViewAllClubs ? 'all' : permissions.assignedClubId
  );
  const [accountFilter, setAccountFilter] = useState<'all' | AccountType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmado' | 'anulado'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [detailAttachment, setDetailAttachment] = useState<AttachmentRecord | null>(null);
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === mode && c.active),
    [categories, mode]
  );

  // Form state
  const today = new Date().toISOString().slice(0, 10);
  const [concept, setConcept] = useState('');
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(today);
  const [clubId, setClubId] = useState(
    permissions.canViewAllClubs ? clubs[0]?.id || 'ministerio-franconia' : permissions.assignedClubId
  );
  const [categoryId, setCategoryId] = useState(filteredCategories[0]?.id || '');
  const [counterparty, setCounterparty] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [accountType, setAccountType] = useState<AccountType>('caja_general');
  const [notes, setNotes] = useState('');
  const [allowClosedOverride, setAllowClosedOverride] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    previewData?: string;
  } | null>(null);

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (tx.type !== mode) return false;
      if (clubFilter !== 'all' && tx.clubId !== clubFilter) return false;
      if (accountFilter !== 'all' && normalizeAccountType(tx.accountType) !== accountFilter) {
        return false;
      }
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (q) {
        const hay = `${tx.recordNumber} ${tx.concept} ${tx.counterparty} ${tx.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, mode, clubFilter, accountFilter, statusFilter, search]);

  const totalConfirmed = useMemo(
    () =>
      rows
        .filter((r) => r.status === 'confirmado' && !r.isReversal)
        .reduce((acc, r) => acc + r.amount, 0),
    [rows]
  );

  const handleOpenCreate = () => {
    setFormError(null);
    setConcept('');
    setDescription('');
    setAmountStr('');
    setDate(new Date().toISOString().slice(0, 10));
    setClubId(permissions.canViewAllClubs ? clubs[0]?.id || 'ministerio-franconia' : permissions.assignedClubId);
    setCategoryId(filteredCategories[0]?.id || '');
    setCounterparty('');
    setPaymentMethod('efectivo');
    setAccountType('caja_general');
    setNotes('');
    setAllowClosedOverride(false);
    setAttachmentFile(null);
    setModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setAttachmentFile(null);
      return;
    }
    if (file.size > 400000 && !file.type.startsWith('image/')) {
      setAttachmentFile({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        sizeBytes: file.size,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      setAttachmentFile({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        previewData: result && result.length <= 440000 ? result : undefined,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const amount = Number(amountStr);
    const validation = validateTransactionInput(
      {
        concept,
        amount,
        date,
        clubId,
        categoryId,
        counterparty,
        allowClosedPeriodOverride: allowClosedOverride,
      },
      periods,
      permissions
    );
    if (!validation.valid) {
      setFormError(validation.error);
      return;
    }

    const cat = categories.find((c) => c.id === categoryId);
    setSubmitting(true);
    try {
      await onCreateTransaction({
        type: mode,
        concept,
        description,
        amount,
        date,
        clubId,
        categoryId,
        categoryName: cat?.name || 'General',
        counterparty,
        paymentMethod,
        accountType,
        notes,
        allowClosedPeriodOverride: allowClosedOverride,
        attachment: attachmentFile || undefined,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewDetail = async (tx: Transaction) => {
    setDetailTx(tx);
    setDetailAttachment(null);
    if (tx.attachmentId) {
      const att = await onFetchAttachment(tx.attachmentId);
      setDetailAttachment(att);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voidReason.trim().length < 5) return;
    setSubmitting(true);
    try {
      await onVoidTransaction(voidTarget, voidReason.trim());
      setVoidTarget(null);
      setVoidReason('');
    } finally {
      setSubmitting(false);
    }
  };

  const periodIsCurrentlyClosed = isPeriodClosed(date, periods);

  return (
    <div className="space-y-5">
      {/* Encabezado de acciones */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <label htmlFor="tx-search" className="sr-only">
              Buscar {modePlural.toLowerCase()}
            </label>
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="tx-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar por número, concepto o ${isIncome ? 'pagador' : 'proveedor'}...`}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
            />
          </div>

          <select
            aria-label="Filtrar por club"
            disabled={!permissions.canViewAllClubs}
            value={clubFilter}
            onChange={(e) => setClubFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
          >
            {permissions.canViewAllClubs && <option value="all">Todos los clubes</option>}
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortName}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por cuenta"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value as 'all' | AccountType)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">Todas las cuentas</option>
            <option value="caja_general">Caja General</option>
            <option value="caja_chica">Caja Chica</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['all', 'confirmado', 'anulado'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'all' ? 'Todos' : st === 'confirmado' ? 'Confirmados' : 'Anulados'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0">
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total {modePlural.toLowerCase()} filtrados</p>
            <p
              className={`text-base font-bold font-mono tabular-nums ${
                isIncome ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatDOP(totalConfirmed)}
            </p>
          </div>
          {permissions.canCreateTransaction && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#5B1823] text-white text-sm font-semibold rounded-lg hover:bg-[#431019] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#F5B841]" />
              Registrar {modeLabel}
            </button>
          )}
        </div>
      </div>

      {/* Tabla de movimientos */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-1">
              No hay {modePlural.toLowerCase()} registrados con estos filtros
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Registre un nuevo movimiento o ajuste los criterios de búsqueda.
            </p>
            {permissions.canCreateTransaction && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Registrar primer {modeLabel.toLowerCase()}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">N.º Registro</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Concepto y categoría</th>
                  <th className="py-3 px-4">Club</th>
                  <th className="py-3 px-4">{isIncome ? 'Pagador' : 'Proveedor'}</th>
                  <th className="py-3 px-4">Cuenta / Estado</th>
                  <th className="py-3 px-4 text-right">Monto (DOP)</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {rows.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {tx.recordNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100 text-sm">{tx.concept}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tx.categoryName}
                        {tx.attachmentName ? ` · Comprobante: ${tx.attachmentName}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {clubMap.get(tx.clubId) || tx.clubId}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{tx.counterparty}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {ACCOUNT_LABELS[normalizeAccountType(tx.accountType)]}
                      </span>
                      <span aria-hidden="true" className="mx-1 text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod] || tx.paymentMethod}
                      </span>
                      <span aria-hidden="true" className="mx-1 text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span
                        className={
                          tx.status === 'confirmado'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-red-700 dark:text-red-400 font-medium'
                        }
                      >
                        {tx.status === 'confirmado' ? 'Confirmado' : 'Anulado'}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        tx.status === 'anulado'
                          ? 'text-slate-400 dark:text-slate-500 line-through'
                          : isIncome
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {formatDOP(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDetail(tx)}
                          aria-label={`Ver detalle de ${tx.recordNumber}`}
                          className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {permissions.canVoidTransaction &&
                          tx.status === 'confirmado' &&
                          !tx.isInternalTransfer &&
                          !tx.isReversal && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(tx);
                                setVoidReason('');
                              }}
                              aria-label={`Anular ${tx.recordNumber}`}
                              className="p-1.5 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 border border-red-200 dark:border-red-800/70 rounded-md cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Registro */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-modal-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-6 my-8 shadow-xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-5">
              <div>
                <h2 id="tx-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Registrar {modeLabel}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  El número de registro se genera automáticamente al confirmar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 px-2 py-1 cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            {formError && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="tx-concept" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Concepto *
                  </label>
                  <input
                    id="tx-concept"
                    type="text"
                    required
                    value={concept}
                    onChange={(e) => setConcept(e.target.value)}
                    placeholder={
                      isIncome
                        ? 'Ej. Cuotas mensuales de Conquistadores'
                        : 'Ej. Compra de alimentos para campamento'
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>

                <div>
                  <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Monto (RD$) *
                  </label>
                  <input
                    id="tx-amount"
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
                  <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Fecha *
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>

                <div>
                  <label htmlFor="tx-club" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Club correspondiente *
                  </label>
                  <select
                    id="tx-club"
                    disabled={!permissions.canViewAllClubs}
                    value={clubId}
                    onChange={(e) => setClubId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Categoría *
                  </label>
                  <select
                    id="tx-cat"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {filteredCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-counterparty" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isIncome ? 'Persona o entidad que paga *' : 'Proveedor o beneficiario *'}
                  </label>
                  <input
                    id="tx-counterparty"
                    type="text"
                    required
                    value={counterparty}
                    onChange={(e) => setCounterparty(e.target.value)}
                    placeholder={isIncome ? 'Nombre completo o entidad' : 'Comercio, proveedor o persona'}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>

                <div>
                  <label htmlFor="tx-account" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cuenta contable *
                  </label>
                  <select
                    id="tx-account"
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="caja_general">Caja General</option>
                    <option value="caja_chica">Caja Chica</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Método de pago *
                  </label>
                  <select
                    id="tx-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia bancaria</option>
                    <option value="deposito">Depósito bancario</option>
                    <option value="otro">Otro</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="tx-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Descripción
                  </label>
                  <textarea
                    id="tx-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detalle adicional de la operación..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>

                <div>
                  <label htmlFor="tx-attachment" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Comprobante (imagen o PDF)
                  </label>
                  <label
                    htmlFor="tx-attachment"
                    className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="truncate">
                      {attachmentFile ? attachmentFile.fileName : 'Adjuntar archivo comprobante'}
                    </span>
                  </label>
                  <input
                    id="tx-attachment"
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </div>

                <div>
                  <label htmlFor="tx-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Observaciones
                  </label>
                  <input
                    id="tx-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Referencia bancaria, recibo, etc."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                  />
                </div>
              </div>

              {periodIsCurrentlyClosed && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <p className="font-medium">
                    Aviso: La fecha seleccionada pertenece a un período contable cerrado ({date.slice(0, 7)}).
                  </p>
                  {permissions.canOverrideClosedPeriod && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowClosedOverride}
                        onChange={(e) => setAllowClosedOverride(e.target.checked)}
                      />
                      <span>Autorizar registro excepcional como Administrador general</span>
                    </label>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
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
                  {submitting ? 'Guardando...' : `Confirmar ${modeLabel}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalle y Comprobante */}
      {detailTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-detail-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{detailTx.recordNumber}</p>
                <h2 id="tx-detail-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {detailTx.concept}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs mb-4">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Monto</dt>
                <dd className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                  {formatDOP(detailTx.amount)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Estado</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {detailTx.status === 'confirmado' ? 'Confirmado' : 'Anulado'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Club</dt>
                <dd className="text-slate-900 dark:text-slate-100">{clubMap.get(detailTx.clubId) || detailTx.clubId}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Categoría</dt>
                <dd className="text-slate-900 dark:text-slate-100">{detailTx.categoryName}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{detailTx.type === 'ingreso' ? 'Pagador' : 'Proveedor'}</dt>
                <dd className="text-slate-900 dark:text-slate-100">{detailTx.counterparty}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Cuenta</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {ACCOUNT_LABELS[normalizeAccountType(detailTx.accountType)]}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Fecha y método</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {detailTx.date} · {PAYMENT_METHOD_LABELS[detailTx.paymentMethod]}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Registrado por</dt>
                <dd className="text-slate-900 dark:text-slate-100">{detailTx.createdByName}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Última actualización</dt>
                <dd className="text-slate-900 dark:text-slate-100">{formatDateTimeSantoDomingo(detailTx.updatedAt)}</dd>
              </div>
            </dl>

            {detailTx.description && (
              <div className="mb-3 text-xs">
                <p className="text-slate-500 dark:text-slate-400 mb-0.5">Descripción</p>
                <p className="text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  {detailTx.description}
                </p>
              </div>
            )}

            {detailTx.notes && (
              <div className="mb-3 text-xs">
                <p className="text-slate-500 dark:text-slate-400 mb-0.5">Observaciones</p>
                <p className="text-slate-800 dark:text-slate-200">{detailTx.notes}</p>
              </div>
            )}

            {detailTx.attachmentName && (
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  Comprobante: {detailTx.attachmentName}
                </p>
                {detailAttachment?.previewData && detailAttachment.mimeType.startsWith('image/') && (
                  <img
                    src={detailAttachment.previewData}
                    alt={`Comprobante ${detailTx.attachmentName}`}
                    className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-950"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmación de Anulación / Reverso */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="void-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-xl"
          >
            <h2 id="void-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Anular movimiento con reverso auditable
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              El registro <strong>{voidTarget.recordNumber}</strong> ({formatDOP(voidTarget.amount)}) no se eliminará del sistema. Se marcará como <strong>anulado</strong> y se generará un contra-asiento de reverso con trazabilidad en auditoría.
            </p>
            <form onSubmit={handleConfirmVoid} className="space-y-4">
              <div>
                <label htmlFor="void-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Motivo de la anulación * (mínimo 5 caracteres)
                </label>
                <textarea
                  id="void-reason"
                  required
                  minLength={5}
                  rows={3}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Explique la razón del ajuste o anulación..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || voidReason.trim().length < 5}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Procesando...' : 'Confirmar Anulación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
