import React, { useMemo, useState } from 'react';
import { Shield, UserCheck } from 'lucide-react';
import { ROLE_LABELS, formatDateTimeSantoDomingo } from '../lib/accounting';
import type { Club, RolePermissions, RoleType, UserRoleRecord } from '../types/finance';

interface UsersViewProps {
  users: UserRoleRecord[];
  clubs: Club[];
  currentUser: UserRoleRecord;
  permissions: RolePermissions;
  isDemoMode: boolean;
  onUpdateUserRole: (target: UserRoleRecord, role: RoleType, clubId: string, active: boolean) => Promise<void>;
  onSwitchDemoRole?: (role: RoleType, clubId: string) => void;
}

const ROLE_DESCRIPTIONS: { role: RoleType; summary: string }[] = [
  {
    role: 'admin_general',
    summary: 'Acceso completo a todos los clubes, usuarios, categorías, auditoría y configuración.',
  },
  {
    role: 'tesorero_general',
    summary: 'Acceso global a finanzas de todos los clubes, registro, validación, cierres e informes.',
  },
  {
    role: 'director_club',
    summary: 'Acceso únicamente a su club para consulta de balance, movimientos y presupuestos.',
  },
  {
    role: 'tesorero_club',
    summary: 'Registro de ingresos, egresos, comprobantes e informes exclusivamente de su club.',
  },
];

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  clubs,
  currentUser,
  permissions,
  isDemoMode,
  onUpdateUserRole,
  onSwitchDemoRole,
}) => {
  const [editingUser, setEditingUser] = useState<UserRoleRecord | null>(null);
  const [editRole, setEditRole] = useState<RoleType>('tesorero_club');
  const [editClubId, setEditClubId] = useState('ministerio-franconia');
  const [editActive, setEditActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const openEdit = (u: UserRoleRecord) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditClubId(u.clubId);
    setEditActive(u.active);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    try {
      await onUpdateUserRole(editingUser, editRole, editClubId, editActive);
      setEditingUser(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Matriz de roles */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-[#5B1823]" />
          <h2 className="text-base font-semibold text-slate-900">
            Matriz de Roles y Permisos (RBAC)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {ROLE_DESCRIPTIONS.map((item) => (
            <div key={item.role} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-semibold text-slate-900 mb-1">
                {ROLE_LABELS[item.role]}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tabla de usuarios */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Usuarios registrados ({users.length})
            </h2>
            <p className="text-xs text-slate-500">
              Los permisos se validan tanto en la interfaz como en las reglas de seguridad de Firestore.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Rol asignado</th>
                <th className="py-3 px-4">Club / Alcance</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4">Actualización</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 text-sm">
                      {u.displayName}
                      {u.uid === currentUser.uid ? ' (Sesión actual)' : ''}
                    </p>
                    <p className="text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800">
                    {ROLE_LABELS[u.role]}
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    {clubMap.get(u.clubId) || u.clubId}
                  </td>
                  <td className="py-3 px-4">
                    <span className={u.active ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                      {u.active ? 'Activo' : 'Inactivo / Pendiente'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-500">
                    {formatDateTimeSantoDomingo(u.updatedAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    {permissions.canManageUsers && (
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Editar permisos
                      </button>
                    )}
                    {isDemoMode && onSwitchDemoRole && (
                      <button
                        type="button"
                        onClick={() => onSwitchDemoRole(u.role, u.clubId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#5B1823] bg-rose-50 border border-[#5B1823]/20 rounded-lg hover:bg-rose-100 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Simular vista
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal edición de rol */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="usr-edit-title"
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6"
          >
            <h2 id="usr-edit-title" className="text-base font-semibold text-slate-900 mb-1">
              Asignar Rol y Club
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              {editingUser.displayName} · {editingUser.email}
            </p>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="usr-role" className="block text-xs font-medium text-slate-700 mb-1">
                  Rol del usuario
                </label>
                <select
                  id="usr-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as RoleType)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="admin_general">Administrador general</option>
                  <option value="tesorero_general">Tesorero general</option>
                  <option value="director_club">Director de club</option>
                  <option value="tesorero_club">Tesorero de club</option>
                  <option value="pendiente">Pendiente de asignación</option>
                </select>
              </div>

              <div>
                <label htmlFor="usr-club" className="block text-xs font-medium text-slate-700 mb-1">
                  Club asignado
                </label>
                <select
                  id="usr-club"
                  value={editClubId}
                  onChange={(e) => setEditClubId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                />
                <span>Usuario activo con acceso habilitado</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B1823] rounded-lg hover:bg-[#431019] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
