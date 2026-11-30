import React from 'react';
import {
  ArrowLeftRight,
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  FileBarChart2,
  LayoutDashboard,
  PieChart,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type { NavSection, RolePermissions } from '../types/finance';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  permissions: RolePermissions;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresManageUsers?: boolean;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ingresos', label: 'Ingresos', icon: ArrowUpCircle },
  { id: 'egresos', label: 'Egresos', icon: ArrowDownCircle },
  { id: 'transferencias', label: 'Transferencias', icon: ArrowLeftRight },
  { id: 'presupuestos', label: 'Presupuestos', icon: PieChart },
  { id: 'informes', label: 'Informes', icon: FileBarChart2 },
  { id: 'clubes', label: 'Clubes', icon: Building2 },
  { id: 'usuarios', label: 'Usuarios', icon: Users },
  { id: 'auditoria', label: 'Auditoría', icon: ShieldAlert },
  { id: 'configuracion', label: 'Configuración', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelect,
  permissions,
  mobileOpen,
  onCloseMobile,
}) => {
  const navContent = (
    <div className="flex flex-col h-full bg-[#431019] dark:bg-[#2A0A10] text-rose-50 w-64 shrink-0 border-r border-[#5B1823] dark:border-[#431019]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-[#5B1823] dark:border-[#431019]">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/image_f66ba046.png"
            alt="Logo Ministerio de Clubes Franconia"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover border border-[#E59F25]/70 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">
              FRANCONIA FINANCE
            </p>
            <p className="text-xs text-[#F5B841] truncate">
              Ministerio de Clubes
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú lateral"
          className="lg:hidden p-1.5 text-rose-200 hover:text-white rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          if (item.id === 'usuarios' && !permissions.canViewAllClubs && !permissions.canManageUsers) {
            return null;
          }
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#5B1823] dark:bg-[#431019] text-[#F5B841] border border-[#E59F25]/40'
                  : 'text-rose-100/85 hover:bg-[#5B1823]/70 dark:hover:bg-[#431019]/70 hover:text-white border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#F5B841]' : 'text-rose-200/75'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Footer institutional scope */}
      <div className="px-5 py-4 border-t border-[#5B1823] dark:border-[#431019] text-xs text-rose-200/80 space-y-1">
        <p className="font-medium text-white truncate">
          IASD Asociación Dominicana del Sureste
        </p>
        <p className="truncate">
          Base de datos en vivo · DOP
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex shrink-0">{navContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex">{navContent}</aside>
        </div>
      )}
    </>
  );
};
