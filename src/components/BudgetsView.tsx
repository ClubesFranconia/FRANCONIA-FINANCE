import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  BUDGET_SCOPE_LABELS,
  computeBudgetMetrics,
  formatDOP,
} from '../lib/accounting';
import type {
  Budget,
  BudgetScope,
  Club,
  RolePermissions,
  Transaction,
  TransactionCategory,
} from '../types/finance';

interface BudgetsViewProps {
  clubs: Club[];
  categories: TransactionCategory[];
  budgets: Budget[];
  transactions: Transaction[];
  permissions: RolePermissions;
  onCreateBudget: (payload: {
    name: string;
    scopeType: BudgetScope;
    clubId: string;
    fiscalYear: number;
    allocatedAmount: number;
    notes: string;
    items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
  }) => Promise<void>;
  onUpdateBudget: (
    budgetId: string,
    payload: {
      name: string;
      scopeType: BudgetScope;
      clubId: string;
      fiscalYear: number;
      allocatedAmount: number;
      notes: string;
      status: 'activo' | 'cerrado';
      items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
    }
  ) => Promise<void>;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  clubs,
  categories,
  budgets,
  transactions,
  permissions,
  onCreateBudget,
  onUpdateBudget,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [name, setName] = useState('');
  const [scopeType, setScopeType] = useState<BudgetScope>('campamento');
  const [clubId, setClubId] = useState(
    permissions.canViewAllClubs ? clubs[0]?.id || 'ministerio-franconia' : permissions.assignedClubId
  );
  const [fiscalYear, setFiscalYear] = useState(2026);
  const [allocatedStr, setAllocatedStr] = useState('');
  const [status, setStatus] = useState<'activo' | 'cerrado'>('activo');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<
    { categoryId: string; description: string; amountStr: string }[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'egreso' && c.active),
    [categories]
  );

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const budgetMetricsList = useMemo(
    () => budgets.map((b) => computeBudgetMetrics(b, transactions)),
    [budgets, transactions]
  );

  const alertsCount = useMemo(
    () => budgetMetricsList.filter((m) => m.alertLevel !== 'normal').length,
    [budgetMetricsList]
  );

  const handleOpenCreate = () => {
    setErrorMsg(null);
    setEditingBudget(null);
    setName('');
    setScopeType('campamento');
    setClubId(permissions.canViewAllClubs ? clubs[0]?.id || 'ministerio-franconia' : permissions.assignedClubId);
    setFiscalYear(2026);
    setAllocatedStr('');
    setStatus('activo');
    setNotes('');
    setItems([
      {
        categoryId: expenseCategories[0]?.id || '',
        description: 'Partida principal',
        amountStr: '',
      },
    ]);
    setModalOpen(true);
  };

  const handleOpenEdit = (budget: Budget) => {
    setErrorMsg(null);
    setEditingBudget(budget);
    setName(budget.name);
    setScopeType(budget.scopeType);
    setClubId(permissions.canViewAllClubs ? budget.clubId : permissions.assignedClubId);
    setFiscalYear(budget.fiscalYear);
    setAllocatedStr(String(budget.allocatedAmount));
    setStatus(budget.status === 'cerrado' ? 'cerrado' : 'activo');
    setNotes(budget.notes || '');
    setItems(
      (budget.items || []).map((item) => ({
        categoryId: item.categoryId,
        description: item.description,
        amountStr: String(item.allocatedAmount),
      }))
    );
    setModalOpen(true);
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        categoryId: expenseCategories[0]?.id || '',
        description: '',
        amountStr: '',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const allocatedAmount = Number(allocatedStr);
    if (!name.trim() || !Number.isFinite(allocatedAmount) || allocatedAmount <= 0) {
      setErrorMsg('Ingrese un nombre válido y un monto presupuestado mayor que cero.');
      return;
    }

    const parsedItems = items
      .filter((i) => i.categoryId && Number(i.amountStr) > 0)
      .map((i) => ({
        categoryId: i.categoryId,
        categoryName: categories.find((c) => c.id === i.categoryId)?.name || 'Egreso',
        description: i.description.trim() || 'Partida presupuestaria',
        allocatedAmount: Number(i.amountStr),
      }));

    setSubmitting(true);
    try {
      if (editingBudget) {
        await onUpdateBudget(editingBudget.id, {
          name,
          scopeType,
          clubId,
          fiscalYear,
          allocatedAmount,
          notes,
          status,
          items: parsedItems,
        });
      } else {
        await onCreateBudget({
          name,
          scopeType,
          clubId,
          fiscalYear,
          allocatedAmount,
          notes,
          items: parsedItems,
        });
      }
      setModalOpen(false);
      setEditingBudget(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : editingBudget
          ? 'No se pudo actualizar el presupuesto.'
          : 'No se pudo crear el presupuesto.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header resumen */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Ejecución presupuestaria y alertas automáticas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Umbrales configurados: advertencia al alcanzar el 80% y alerta crítica al superar el 100%.
            {alertsCount > 0 ? ` · ${alertsCount} presupuesto(s) en alerta` : ''}
          </p>
        </div>

        {permissions.canManageBudgets && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#5B1823] text-white text-sm font-semibold rounded-lg hover:bg-[#431019] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#F5B841]" />
            Nuevo Presupuesto
          </button>
        )}
      </div>

      {/* Lista de Presupuestos */}
      {budgetMetricsList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-1">
            No hay presupuestos configurados
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cree un presupuesto por club, actividad, campamento, camporee o año fiscal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {budgetMetricsList.map(({ budget, executedAmount, remainingAmount, executionPercent, alertLevel }) => {
            const clampedBar = Math.min(100, Math.max(0, executionPercent));
            return (
              <article
                key={budget.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {BUDGET_SCOPE_LABELS[budget.scopeType]} · Año {budget.fiscalYear}
                        {budget.status === 'cerrado' ? ' · Cerrado' : ''}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {budget.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {clubMap.get(budget.clubId) || budget.clubId}
                      </p>
                    </div>
                    <div className="flex items-start gap-2 shrink-0">
                      <div className="text-right">
                        {alertLevel === 'excedido' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                            <AlertCircle className="w-4 h-4" />
                            Excedido ({executionPercent.toFixed(1)}%)
                          </span>
                        ) : alertLevel === 'alerta_80' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-4 h-4" />
                            Alerta 80% ({executionPercent.toFixed(1)}%)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            Nominal ({executionPercent.toFixed(1)}%)
                          </span>
                        )}
                      </div>
                      {permissions.canManageBudgets && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(budget)}
                          aria-label={`Editar presupuesto ${budget.name}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Editar
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Barra de progreso */}
                  <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-4">
                    <div
                      className={`h-full transition-all ${
                        alertLevel === 'excedido'
                          ? 'bg-red-600'
                          : alertLevel === 'alerta_80'
                          ? 'bg-[#E59F25]'
                          : 'bg-[#5B1823] dark:bg-[#9F2B3F]'
                      }`}
                      style={{ width: `${clampedBar}%` }}
                    />
                  </div>

                  {/* Métricas numéricas */}
                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Presupuestado</p>
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {formatDOP(budget.allocatedAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Ejecutado</p>
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {formatDOP(executedAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Saldo disponible</p>
                      <p
                        className={`font-mono font-semibold tabular-nums mt-0.5 ${
                          remainingAmount < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatDOP(remainingAmount)}
                      </p>
                    </div>
                  </div>

                  {/* Partidas */}
                  {budget.items && budget.items.length > 0 && (
                    <div className="mt-3 space-y-1">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Partidas asignadas:</p>
                      {budget.items.map((item) => (
                        <div key={item.id} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                          <span>
                            {item.categoryName} · {item.description}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDOP(item.allocatedAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {budget.notes && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {budget.notes}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal de creación */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bud-modal-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 my-8 shadow-xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h2 id="bud-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingBudget ? 'Editar Presupuesto' : 'Crear Presupuesto'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingBudget(null);
                }}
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

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="bud-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre del presupuesto *
                </label>
                <input
                  id="bud-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Campamento de Verano Javerim 2026"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bud-scope" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipo / Alcance *
                  </label>
                  <select
                    id="bud-scope"
                    value={scopeType}
                    onChange={(e) => setScopeType(e.target.value as BudgetScope)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="club">Club</option>
                    <option value="actividad">Actividad</option>
                    <option value="campamento">Campamento</option>
                    <option value="camporee">Camporee</option>
                    <option value="anual">Año fiscal</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="bud-club" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Club *
                  </label>
                  <select
                    id="bud-club"
                    disabled={!permissions.canViewAllClubs}
                    value={clubId}
                    onChange={(e) => setClubId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="bud-year" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Año fiscal *
                  </label>
                  <input
                    id="bud-year"
                    type="number"
                    min={2020}
                    max={2100}
                    required
                    value={fiscalYear}
                    onChange={(e) => setFiscalYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className={`grid grid-cols-1 ${editingBudget ? 'sm:grid-cols-2' : ''} gap-3`}>
                <div>
                  <label htmlFor="bud-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Monto total presupuestado (RD$) *
                  </label>
                  <input
                    id="bud-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={allocatedStr}
                    onChange={(e) => setAllocatedStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                {editingBudget && (
                  <div>
                    <label htmlFor="bud-status" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Estado
                    </label>
                    <select
                      id="bud-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value === 'cerrado' ? 'cerrado' : 'activo')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="activo">Activo</option>
                      <option value="cerrado">Cerrado</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Partidas por categoría */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Partidas vinculadas por categoría de egreso
                  </span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="text-xs font-medium text-slate-900 dark:text-[#F5B841] hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                  >
                    + Agregar partida
                  </button>
                </div>
                <div className="space-y-2">
                  {items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        aria-label={`Categoría partida ${idx + 1}`}
                        value={item.categoryId}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, categoryId: e.target.value } : it))
                          )
                        }
                        className="col-span-4 px-2 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      >
                        {expenseCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        aria-label={`Descripción partida ${idx + 1}`}
                        placeholder="Descripción"
                        value={item.description}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                          )
                        }
                        className="col-span-4 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="number"
                        aria-label={`Monto partida ${idx + 1}`}
                        placeholder="Monto RD$"
                        value={item.amountStr}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, amountStr: e.target.value } : it))
                          )
                        }
                        className="col-span-3 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="button"
                        aria-label={`Quitar partida ${idx + 1}`}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="bud-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones
                </label>
                <input
                  id="bud-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas de aprobación o alcance..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditingBudget(null);
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#5B1823] rounded-lg hover:bg-[#431019] disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Guardando...'
                    : editingBudget
                    ? 'Guardar Cambios'
                    : 'Guardar Presupuesto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
