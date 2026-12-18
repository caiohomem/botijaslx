'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { HistoryBrowser } from '@/components/HistoryBrowser';
import { CreateCustomerForm } from '@/components/CreateCustomerForm';
import { customersApi, cylindersApi, CustomerCylinder } from '@/lib/api';
import { clampPhoneDigits, detectPhoneMode, getPhoneMaxDigits, PhoneMode } from '@/lib/phone';

interface SelectedCustomer {
  customerId: string;
  name: string;
  phone: string;
  phoneType: string;
}

export default function ClientesPage() {
  const t = useTranslations();
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer | null>(null);
  const [historyView, setHistoryView] = useState<'idle' | 'customer' | 'cylinder' | 'problems'>('idle');
  const [manageOpen, setManageOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [cylinders, setCylinders] = useState<CustomerCylinder[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Edit customer form state
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [formData, setFormData] = useState({ name: '', phone: '' });
  const [phoneMode, setPhoneMode] = useState<PhoneMode>('pt');
  const maxPhoneDigits = getPhoneMaxDigits(phoneMode);

  useEffect(() => {
    setFormData((current) => ({ ...current, phone: clampPhoneDigits(current.phone, phoneMode) }));
  }, [phoneMode]);

  // Delete confirmation states
  const [confirmDeleteCylinder, setConfirmDeleteCylinder] = useState<string | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  const handleSelectCustomer = async (customer: SelectedCustomer) => {
    setShowCreateForm(false);
    setSelectedCustomer(customer);
    setLoading(true);
    setError(null);
    setCylinders([]);
    setEditingCustomer(false);
    setConfirmDeleteCustomer(false);
    setConfirmDeleteCylinder(null);
    setDeleteError(null);
    setManageOpen(false);

    try {
      const data = await customersApi.getCylinders(customer.customerId);
      setCylinders(data.cylinders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar botijas');
    } finally {
      setLoading(false);
    }
  };

  const handleEditCustomer = () => {
    if (selectedCustomer) {
      const detectedMode = selectedCustomer.phoneType?.toLowerCase() === 'international'
        ? 'international'
        : detectPhoneMode(selectedCustomer.phone);
      setFormData({ name: selectedCustomer.name, phone: selectedCustomer.phone });
      setPhoneMode(detectedMode);
      setEditingCustomer(true);
      setError(null);
    }
  };

  const handleSaveCustomer = async () => {
    if (!selectedCustomer || !formData.name.trim() || !formData.phone.trim()) return;

    setActionLoading('customer');
    setError(null);

    try {
      // Update name if changed
      if (formData.name !== selectedCustomer.name) {
        await customersApi.updateName(selectedCustomer.customerId, formData.name.trim());
      }

      // Update phone if changed
      if (formData.phone !== selectedCustomer.phone) {
        await customersApi.updatePhone(selectedCustomer.customerId, formData.phone.trim(), phoneMode);
      }

      // Refresh customer data
      setSelectedCustomer(prev => (prev ? { ...prev, name: formData.name, phone: formData.phone, phoneType: phoneMode } : null));
      setEditingCustomer(false);
      showSuccess(t('clientes.customerUpdated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar cliente');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingCustomer(false);
    setFormData({ name: '', phone: '' });
    setError(null);
  };

  const handleDeleteCylinder = async (cylinderId: string) => {
    setActionLoading('cylinder');
    setError(null);
    setConfirmDeleteCylinder(null);

    try {
      await cylindersApi.delete(cylinderId);
      setCylinders(prev => prev.filter(c => c.cylinderId !== cylinderId));
      showSuccess(t('clientes.cylinderDeleted'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao eliminar botija');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!selectedCustomer) return;
    setActionLoading('customer');
    setDeleteError(null);

    try {
      await customersApi.delete(selectedCustomer.customerId);
      setSelectedCustomer(null);
      setCylinders([]);
      setConfirmDeleteCustomer(false);
      showSuccess(t('clientes.customerDeleted'));
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Erro ao eliminar cliente';
      setDeleteError(errorMsg);
      setActionLoading(null);
    }
  };

  const handleClear = () => {
    setSelectedCustomer(null);
    setShowCreateForm(false);
    setCylinders([]);
    setError(null);
    setEditingCustomer(false);
    setConfirmDeleteCustomer(false);
    setConfirmDeleteCylinder(null);
    setDeleteError(null);
    setHistoryView('idle');
    setManageOpen(false);
  };

  const statusLabel = (group: 'cylinder.status' | 'order.status', value: string) => {
    const key = `${group}.${value.toLowerCase()}`;
    return t.has(key) ? t(key) : value;
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('clientes.title')}</h1>

      {!showCreateForm ? (
        <div className="space-y-4">
          <HistoryBrowser
            onCustomerSelected={handleSelectCustomer}
            onViewChange={(view) => {
              setHistoryView(view);
              if (view === 'cylinder' || view === 'problems') setManageOpen(false);
            }}
          />
          {!selectedCustomer && historyView === 'idle' && (
            <button
              onClick={() => setShowCreateForm(true)}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90"
            >
              {t('customer.create')}
            </button>
          )}
        </div>
      ) : (
        <CreateCustomerForm
          onCreated={handleSelectCustomer}
          onCancel={() => setShowCreateForm(false)}
        />
      )}

      {/* Success message */}
      {successMessage && (
        <div className="p-3 bg-green-500/10 text-green-600 dark:text-green-400 rounded-lg">
          {successMessage}
        </div>
      )}

      {selectedCustomer && historyView === 'cylinder' && !manageOpen && (
        <button
          onClick={() => setManageOpen(true)}
          className="text-sm font-medium text-primary hover:underline"
        >
          {t('clientes.manage')}
        </button>
      )}

      {/* Customer Detail */}
      {selectedCustomer && (historyView !== 'cylinder' || manageOpen) && (
        <div className="space-y-4">
          {/* Customer Header Card */}
          <div className="p-4 border rounded-lg bg-muted/30 space-y-3">
            <div className="flex justify-between items-start gap-3">
              <div className="flex-1">
                {!editingCustomer ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <div>
                        <div className="font-semibold text-lg">{selectedCustomer.name}</div>
                        <div className="text-sm text-muted-foreground">{selectedCustomer.phone}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">{t('customer.name')}</label>
                      <input
                        type="text"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full px-3 py-2 border rounded text-sm bg-background"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">{t('customer.phone')}</label>
                      <div className="flex gap-2 mb-2">
                        <button
                          type="button"
                          onClick={() => setPhoneMode('pt')}
                          className={`px-3 py-2 border rounded text-xs ${phoneMode === 'pt' ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}
                        >
                          PT 🇵🇹
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneMode('international')}
                          className={`px-3 py-2 border rounded text-xs ${phoneMode === 'international' ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}
                        >
                          {t('customer.international')}
                        </button>
                      </div>
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: clampPhoneDigits(e.target.value, phoneMode) })}
                        maxLength={maxPhoneDigits}
                        className="w-full px-3 py-2 border rounded text-sm bg-background"
                        placeholder={phoneMode === 'pt' ? '912345678' : '351912345678'}
                      />
                    </div>
                  </div>
                )}
              </div>
              <button
                onClick={handleClear}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                {t('common.back')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!editingCustomer ? (
              <button
                onClick={handleEditCustomer}
                className="text-sm text-primary hover:underline"
              >
                {t('common.edit')}
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={handleSaveCustomer}
                  disabled={actionLoading === 'customer' || !formData.name.trim() || !formData.phone.trim()}
                  className="px-3 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
                >
                  {actionLoading === 'customer' ? '...' : t('common.save')}
                </button>
                <button
                  onClick={handleCancelEdit}
                  className="px-3 py-2 border rounded text-sm hover:bg-accent"
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}

            {/* Delete customer section */}
            {!confirmDeleteCustomer ? (
              <button
                onClick={() => {
                  setConfirmDeleteCustomer(true);
                  setDeleteError(null);
                }}
                className="text-sm text-destructive hover:underline"
              >
                {t('clientes.deleteCustomer')}
              </button>
            ) : null}
            </div>
            {confirmDeleteCustomer && (
              <div className="p-3 border border-destructive rounded-lg bg-destructive/10 space-y-2">
                <p className="text-sm font-medium text-destructive">
                  {t('clientes.confirmDeleteCustomer', { name: selectedCustomer.name })}
                </p>
                {deleteError && (
                  <div className="p-2 bg-destructive/20 text-destructive text-xs rounded">
                    {deleteError}
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    onClick={handleDeleteCustomer}
                    disabled={actionLoading === 'customer'}
                    className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium disabled:opacity-50"
                  >
                    {actionLoading === 'customer' ? '...' : t('common.delete')}
                  </button>
                  <button
                    onClick={() => {
                      setConfirmDeleteCustomer(false);
                      setDeleteError(null);
                    }}
                    className="px-4 py-2 border rounded-lg text-sm hover:bg-accent"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 bg-destructive/10 text-destructive rounded-lg">{error}</div>
          )}

          {/* Cylinders List */}
          {loading && !cylinders.length && (
            <div className="text-center text-muted-foreground py-8">{t('common.loading')}</div>
          )}

          {!loading && (
            <div className="space-y-3">
              <button
                onClick={() => setManageOpen((open) => !open)}
                className="font-semibold hover:underline"
              >
                {t('clientes.cylinders')} ({cylinders.length})
              </button>
              {manageOpen && (
              cylinders.length === 0 ? (
                <div className="text-center text-muted-foreground py-8 border-2 border-dashed rounded-lg">
                  {t('clientes.noCylinders')}
                </div>
              ) : (
                <div className="space-y-2">
                  {cylinders.map((cylinder) => (
                    <div
                      key={cylinder.cylinderId}
                      className="border rounded-lg p-3 flex items-center justify-between hover:bg-muted/50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center text-primary font-mono text-sm font-bold">
                          #{cylinder.sequentialNumber}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                            {statusLabel('cylinder.status', cylinder.state)}
                          </span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                            {statusLabel('order.status', cylinder.orderStatus)}
                          </span>
                        </div>
                      </div>

                      {/* Delete cylinder */}
                      {confirmDeleteCylinder === cylinder.cylinderId ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-destructive">
                            {t('common.confirm')}?
                          </span>
                          <button
                            onClick={() => handleDeleteCylinder(cylinder.cylinderId)}
                            disabled={actionLoading === 'cylinder'}
                            className="px-2 py-1 bg-destructive text-destructive-foreground rounded text-xs disabled:opacity-50"
                          >
                            {actionLoading === 'cylinder' ? '...' : t('common.delete')}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteCylinder(null)}
                            className="px-2 py-1 border rounded text-xs hover:bg-accent"
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteCylinder(cylinder.cylinderId)}
                          className="text-destructive text-sm hover:underline"
                        >
                          {t('clientes.deleteCylinder')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
