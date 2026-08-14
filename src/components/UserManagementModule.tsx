import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { User, UserRole } from '../types';
import {
  Users,
  ShieldCheck,
  ShieldAlert,
  UserPlus,
  Edit2,
  UserX,
  UserCheck,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';

export const UserManagementModule: React.FC = () => {
  const {
    users,
    currentUser,
    isMaster,
    addUser,
    updateUser,
    toggleUserActive,
    vendedores,
    zonas,
    vendedorZonasMap,
    addVendedor,
    addZona,
    assignZonaToVendedor,
    removeZonaFromVendedor,
  } = useApp();

  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  // New Vendor / Zone State
  const [newVendedorName, setNewVendedorName] = useState('');
  const [newZonaName, setNewZonaName] = useState('');
  const [selectedVendedorForAssign, setSelectedVendedorForAssign] = useState<string>('');
  const [selectedZonaForAssign, setSelectedZonaForAssign] = useState<string>('');

  // Form State
  const [formData, setFormData] = useState({
    username: '',
    name: '',
    email: '',
    role: 'Administrador' as UserRole,
  });

  if (!isMaster) {
    return (
      <div className="max-w-4xl mx-auto my-12 p-8 bg-amber-50 border border-amber-200 rounded-xl text-center text-amber-900 shadow-xs">
        <ShieldAlert className="w-16 h-16 text-amber-600 mx-auto mb-4" />
        <h2 className="text-xl font-bold mb-2 text-slate-900">Módulo de Gestión de Usuarios Bloqueado</h2>
        <p className="text-xs text-slate-600 max-w-lg mx-auto font-medium">
          Por políticas estrictas de seguridad (RBAC), el módulo de administración de usuarios y asignación de roles es accesible **únicamente por el Rol Master**.
        </p>
        <p className="text-xs text-slate-500 mt-4">
          Su rol activo actual es: <strong className="text-slate-900">{currentUser.role}</strong> ({currentUser.name})
        </p>
      </div>
    );
  }

  const handleOpenCreateModal = () => {
    setEditingUser(null);
    setFormData({ username: '', name: '', email: '', role: 'Administrador' });
    setShowModal(true);
  };

  const handleOpenEditModal = (user: User) => {
    setEditingUser(user);
    setFormData({
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
    });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.username) return;

    if (editingUser) {
      updateUser({
        ...editingUser,
        name: formData.name,
        username: formData.username,
        email: formData.email,
        role: formData.role,
      });
    } else {
      addUser({
        name: formData.name,
        username: formData.username,
        email: formData.email,
        role: formData.role,
        active: true,
      });
    }

    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Module Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 p-6 rounded-xl shadow-xs">
        <div>
          <div className="flex items-center space-x-2">
            <Users className="w-6 h-6 text-indigo-600" />
            <h2 className="text-xl font-extrabold text-slate-900">Módulo de Gestión de Usuarios y Roles (RBAC)</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Administración centralizada de cuentas de analistas, permisos y accesos del sistema
          </p>
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-colors cursor-pointer shadow-xs"
        >
          <UserPlus className="w-4 h-4" />
          <span>Registrar Nuevo Usuario</span>
        </button>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Usuarios Registrados en el Sistema ({users.length})
          </p>
          <span className="text-[11px] bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-md border border-indigo-200 flex items-center gap-1 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" /> Exclusivo Rol Master
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Nombre Completo (Analista)</th>
                <th className="px-4 py-3">Usuario / Email</th>
                <th className="px-4 py-3">Rol Asignado</th>
                <th className="px-4 py-3">Estatus</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-4 py-3 font-bold text-slate-900 flex items-center space-x-2">
                    <UserIcon className="w-4 h-4 text-slate-400" />
                    <span>{u.name}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">
                    <div className="font-semibold text-slate-900">{u.username}</div>
                    <div className="text-[10px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-1 rounded-md font-bold text-[10px] uppercase tracking-wide border ${
                        u.role === 'Master'
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : u.role === 'Administrador'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        u.active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {u.active ? 'ACTIVO' : 'INACTIVO'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => handleOpenEditModal(u)}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md transition-colors cursor-pointer"
                      title="Editar Usuario"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {u.id !== currentUser.id && (
                      <button
                        onClick={() => toggleUserActive(u.id)}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          u.active
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                        }`}
                        title={u.active ? 'Inactivar Usuario' : 'Activar Usuario'}
                      >
                        {u.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Master Data: Vendedores & Zonas */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              Gestión de Vendedores y Zonas Comerciales
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">
              Añada vendedores, cree nuevas zonas y configure la asignación de rutas comerciales del sistema.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* 1. Formular para Agregar Vendedor */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              1. Crear Nuevo Vendedor
            </h4>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                placeholder="Nombre del Vendedor (ej. Roberto, Carlos M.)"
                value={newVendedorName}
                onChange={(e) => setNewVendedorName(e.target.value)}
                className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs"
              />
              <button
                onClick={() => {
                  if (newVendedorName.trim()) {
                    addVendedor(newVendedorName.trim());
                    setNewVendedorName('');
                  }
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                + Agregar
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {vendedores.map((v) => (
                <span
                  key={v}
                  className="bg-white text-slate-800 border border-slate-200 font-semibold px-2.5 py-1 rounded-md text-[11px] shadow-2xs"
                >
                  {v}
                </span>
              ))}
            </div>
          </div>

          {/* 2. Formulario para Agregar Zona */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              2. Crear Nueva Zona Comercial
            </h4>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                placeholder="Nombre de la Zona (ej. Maracaibo, Valencia)"
                value={newZonaName}
                onChange={(e) => setNewZonaName(e.target.value)}
                className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs"
              />
              <button
                onClick={() => {
                  if (newZonaName.trim()) {
                    addZona(newZonaName.trim());
                    setNewZonaName('');
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                + Agregar
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {zonas.map((z) => (
                <span
                  key={z}
                  className="bg-white text-slate-800 border border-slate-200 font-semibold px-2 py-0.5 rounded-md text-[11px] shadow-2xs"
                >
                  {z}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Asignación de Zonas a Vendedores */}
        <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            3. Asignación de Zonas por Vendedor
          </h4>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Seleccione Vendedor:
              </label>
              <select
                value={selectedVendedorForAssign}
                onChange={(e) => setSelectedVendedorForAssign(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 shadow-xs"
              >
                <option value="">-- Seleccionar Vendedor --</option>
                {vendedores.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Seleccione Zona:
              </label>
              <select
                value={selectedZonaForAssign}
                onChange={(e) => setSelectedZonaForAssign(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 shadow-xs"
              >
                <option value="">-- Seleccionar Zona --</option>
                {zonas.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            <div className="self-end">
              <button
                onClick={() => {
                  if (selectedVendedorForAssign && selectedZonaForAssign) {
                    assignZonaToVendedor(selectedVendedorForAssign, selectedZonaForAssign);
                  }
                }}
                disabled={!selectedVendedorForAssign || !selectedZonaForAssign}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                Asignar Ruta
              </button>
            </div>
          </div>

          {/* Mapeo Actual */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {vendedores.map((v) => {
              const assigned = vendedorZonasMap[v] || [];
              return (
                <div key={v} className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                    <span className="font-extrabold text-xs text-slate-900">{v}</span>
                    <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.5 rounded">
                      {assigned.length} rutas
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {assigned.length === 0 ? (
                      <span className="text-[10px] text-slate-400 italic">Sin zonas asignadas</span>
                    ) : (
                      assigned.map((z) => (
                        <span
                          key={z}
                          className="bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold px-2 py-0.5 rounded text-[10px] flex items-center gap-1"
                        >
                          {z}
                          <button
                            onClick={() => removeZonaFromVendedor(v, z)}
                            className="text-indigo-400 hover:text-indigo-900 font-bold ml-1 cursor-pointer"
                            title="Quitar asignación"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal Modal Form */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-extrabold text-slate-900">
              {editingUser ? 'Editar Usuario / Permisos' : 'Registrar Nuevo Usuario'}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre Completo (Imputación Automática como Analista)
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Carlos Rivas, Eliana Mendoza"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Usuario (Username)
                </label>
                <input
                  type="text"
                  required
                  placeholder="ej. carlos, eliana"
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correo Electrónico
                </label>
                <input
                  type="email"
                  required
                  placeholder="analista@fvgrupoempresarial.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rol Asignado
                </label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-xs"
                >
                  <option value="Administrador">Administrador (Analista de Cobranzas)</option>
                  <option value="Proyección">Proyección (Gerencial - Read Only)</option>
                  <option value="Master">Master (Acceso Total)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1 font-medium">
                  {formData.role === 'Administrador' &&
                    'Puede cargar, editar e importar cobros. Campo ANALISTA será autocompletado e inmutable.'}
                  {formData.role === 'Proyección' &&
                    'Acceso únicamente de LECTURA a proyecciones, conciliaciones y gráficos.'}
                  {formData.role === 'Master' &&
                    'Acceso total ilimitado y administración de usuarios.'}
                </p>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-colors cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
