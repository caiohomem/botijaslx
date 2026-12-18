'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { customersApi, historyApi, cylindersApi, ordersApi, CylinderHistory, CustomerCylindersResult, CustomerOrder, ProblemCylinder } from '@/lib/api';
import { QrScanner } from '@/components/QrScanner';
import { CustomerSearch } from '@/components/CustomerSearch';

type CustomerPick = { customerId: string; name: string; phone: string; phoneType: string };

export function HistoryBrowser({
  onCustomerSelected,
  onViewChange,
  afterSearch,
  resetKey = 0,
}: {
  onCustomerSelected: (customer: CustomerPick) => void;
  onViewChange?: (view: 'idle' | 'customer' | 'cylinder' | 'problems') => void;
  afterSearch?: ReactNode;
  resetKey?: number;
}) {
  const t = useTranslations();
  const [loading, setLoading] = useState(false);
  const [problemLoading, setProblemLoading] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCustomerCylinders, setSelectedCustomerCylinders] = useState<CustomerCylindersResult | null>(null);
  const [expandedCylinder, setExpandedCylinder] = useState<string | null>(null);
  const [cylinderHistory, setCylinderHistory] = useState<CylinderHistory | null>(null);
  const [problemCylinders, setProblemCylinders] = useState<ProblemCylinder[]>([]);
  const [undoModal, setUndoModal] = useState<{ cylinderId: string; historyEntryId: string; eventType: string } | null>(null);
  const [undoComment, setUndoComment] = useState('');
  const [undoLoading, setUndoLoading] = useState(false);
  const [cancelModal, setCancelModal] = useState<{ orderId: string } | null>(null);
  const [cancelNotes, setCancelNotes] = useState('');
  const [cancelLoading, setCancelLoading] = useState(false);

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const getEventIcon = (eventType: string) => {
    switch (eventType) {
      case 'Received': return '📥';
      case 'LabelAssigned': return '🏷️';
      case 'MarkedReady': return '✅';
      case 'Delivered': return '📦';
      case 'ProblemReported': return '⚠️';
      case 'ActionUndone': return '↩️';
      case 'OrderCancelled': return '✕';
      default: return '•';
    }
  };

  const getStateColor = (state: string) => {
    switch (state) {
      case 'Received':
      case 'Open': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
      case 'Ready':
      case 'Completed': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300';
      case 'ReadyForPickup': return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300';
      case 'Problem': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
    }
  };

  const loadCustomer = async (customer: CustomerPick) => {
    setCylinderHistory(null);
    setShowProblems(false);
    setLoading(true);
    setError(null);
    try {
      setSelectedCustomerCylinders(await customersApi.getCylinders(customer.customerId));
      onViewChange?.('customer');
      onCustomerSelected(customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar botijas do cliente');
    } finally {
      setLoading(false);
    }
  };

  const openCylinder = (history: CylinderHistory) => {
    setShowProblems(false);
    setCylinderHistory(history);
    setError(null);
    onViewChange?.('cylinder');
  };

  const closeCylinder = () => {
    setCylinderHistory(null);
    onViewChange?.(selectedCustomerCylinders ? 'customer' : 'idle');
  };

  const refreshCurrentView = async () => {
    if (cylinderHistory) {
      setCylinderHistory(await historyApi.getByCylinderId(cylinderHistory.cylinderId));
      return;
    }
    if (selectedCustomerCylinders) {
      setSelectedCustomerCylinders(await customersApi.getCylinders(selectedCustomerCylinders.customerId));
    }
  };

  const handleUndoAction = async () => {
    if (!undoModal || !undoComment.trim()) return;
    setUndoLoading(true);
    setError(null);
    try {
      await cylindersApi.undoHistoryAction(undoModal.cylinderId, undoModal.historyEntryId, undoComment.trim());
      await refreshCurrentView();
      setUndoModal(null);
      setUndoComment('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dashboard.undoFailed'));
    } finally {
      setUndoLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelModal || !cancelNotes.trim()) return;
    setCancelLoading(true);
    setError(null);
    try {
      await ordersApi.cancel(cancelModal.orderId, cancelNotes.trim());
      if (selectedCustomerCylinders) {
        setSelectedCustomerCylinders(await customersApi.getCylinders(selectedCustomerCylinders.customerId));
      }
      setCancelModal(null);
      setCancelNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dashboard.cancelOrderFailed'));
    } finally {
      setCancelLoading(false);
    }
  };

  useEffect(() => {
    if (resetKey === 0) return;
    setShowProblems(false);
    setProblemCylinders([]);
    setCylinderHistory(null);
    setSelectedCustomerCylinders(null);
    setError(null);
    onViewChange?.('idle');
  }, [resetKey]);

  const closeProblems = () => {
    setShowProblems(false);
    setProblemCylinders([]);
    onViewChange?.(cylinderHistory ? 'cylinder' : selectedCustomerCylinders ? 'customer' : 'idle');
  };

  const loadProblemCylinders = async () => {
    setShowProblems(true);
    onViewChange?.('problems');
    setProblemLoading(true);
    setError(null);
    try {
      setProblemCylinders((await cylindersApi.getProblems()).cylinders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar botijas com problema');
      setProblemCylinders([]);
    } finally {
      setProblemLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 sm:flex-1">
          <CustomerSearch
            onSelect={(customer) => void loadCustomer(customer)}
            onSelectHistory={openCylinder}
            disabled={loading}
          />
        </div>
        <div className="flex gap-2">
          <QrScanner
            variant="icon"
            onScan={(code) => { void historyApi.scanCylinder(code).then(openCylinder).catch((err) => setError(err instanceof Error ? err.message : t('dashboard.cylinderNotFound'))); }}
            label={t('dashboard.scanCamera')}
          />
          <button onClick={() => void loadProblemCylinders()} className="h-[52px] px-3 border rounded-lg text-sm hover:bg-accent">
            {t('dashboard.problemsTab')}
          </button>
        </div>
      </div>
      {afterSearch}
      {error && <div className="p-3 bg-destructive/10 text-destructive rounded-lg">{error}</div>}
      {loading && <div className="text-muted-foreground">{t('common.loading')}</div>}
      {showProblems && (
        <div className="space-y-3">
          <button onClick={closeProblems} className="text-sm text-muted-foreground hover:text-foreground">
            {t('common.back')}
          </button>
          {problemLoading ? <div className="text-muted-foreground">{t('common.loading')}</div> :
          problemCylinders.length === 0 ? <div className="text-center text-muted-foreground py-8 border-2 border-dashed rounded-lg">{t('dashboard.problems.empty')}</div> :
          <div className="space-y-2">{problemCylinders.map((cylinder) => (
          <ProblemCylinderCard key={cylinder.cylinderId} cylinder={cylinder} t={t} formatDate={formatDate} onViewHistory={async (cylinderId) => {
            setCylinderHistory(await historyApi.getByCylinderId(cylinderId));
            setShowProblems(false);
            onViewChange?.('cylinder');
          }} />
        ))}</div>}
        </div>
      )}
      {!showProblems && selectedCustomerCylinders && !cylinderHistory && (
        <div className="space-y-3">
          {(selectedCustomerCylinders.orders?.length ?? 0) === 0 ? (
            <div className="text-center text-muted-foreground py-8 border-2 border-dashed rounded-lg">{t('dashboard.noCylindersForCustomer')}</div>
          ) : selectedCustomerCylinders.orders.map((order) => (
            <OrderHistoryCard key={order.orderId} order={order} expandedCylinder={expandedCylinder} setExpandedCylinder={setExpandedCylinder} getStateColor={getStateColor} formatDate={formatDate} getEventIcon={getEventIcon} t={t}
              onUndoAction={(cylinderId, historyEntryId, eventType) => { setUndoModal({ cylinderId, historyEntryId, eventType }); setUndoComment(''); }}
              onCancelOrder={(orderId) => { setCancelModal({ orderId }); setCancelNotes(''); }} />
          ))}
        </div>
      )}
      {!showProblems && cylinderHistory && (
        <div className="overflow-hidden rounded-xl border">
          <div className="flex items-start justify-between gap-3 border-b bg-muted/30 p-4">
            <div className="min-w-0">
              <div className="font-mono text-2xl font-bold leading-none">#{String(cylinderHistory.sequentialNumber).padStart(4, '0')}</div>
              {cylinderHistory.customerName && (
                <div className="mt-2">
                  <div className="font-medium">{cylinderHistory.customerName}</div>
                  <div className="text-sm text-muted-foreground">{cylinderHistory.customerPhone}</div>
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${getStateColor(cylinderHistory.state)}`}>{t(`cylinder.status.${cylinderHistory.state.toLowerCase()}`)}</span>
              <button onClick={closeCylinder} className="text-sm text-muted-foreground hover:text-foreground">
                {t('common.back')}
              </button>
            </div>
          </div>
          <div className="p-4">
            <CylinderTimeline history={cylinderHistory.history} formatDate={formatDate} getEventIcon={getEventIcon} t={t} inline
              onUndoAction={(historyEntryId, eventType) => { setUndoModal({ cylinderId: cylinderHistory.cylinderId, historyEntryId, eventType }); setUndoComment(''); }} />
          </div>
        </div>
      )}
      {undoModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-background rounded-lg shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold">{t('dashboard.undoTitle')}</h3>
            <p className="text-sm text-muted-foreground">{t('dashboard.undoDescription', { action: t(`dashboard.events.${undoModal.eventType}`) })}</p>
            <textarea value={undoComment} onChange={(e) => setUndoComment(e.target.value)} placeholder={t('dashboard.undoCommentPlaceholder')} className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none" />
            <div className="flex gap-3">
              <button onClick={() => setUndoModal(null)} className="flex-1 px-4 py-2 border rounded-lg">{t('common.cancel')}</button>
              <button onClick={() => void handleUndoAction()} disabled={!undoComment.trim() || undoLoading} className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg disabled:opacity-50">{undoLoading ? t('common.loading') : t('dashboard.deleteAction')}</button>
            </div>
          </div>
        </div>
      )}
      {cancelModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-background rounded-lg shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold">{t('dashboard.cancelOrderTitle')}</h3>
            <textarea value={cancelNotes} onChange={(e) => setCancelNotes(e.target.value)} placeholder={t('dashboard.cancelOrderNotesPlaceholder')} className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none" />
            <div className="flex gap-3">
              <button onClick={() => setCancelModal(null)} className="flex-1 px-4 py-2 border rounded-lg">{t('common.cancel')}</button>
              <button onClick={() => void handleCancelOrder()} disabled={!cancelNotes.trim() || cancelLoading} className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg disabled:opacity-50">{cancelLoading ? t('common.loading') : t('dashboard.cancelOrder')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderHistoryCard({
  order,
  expandedCylinder,
  setExpandedCylinder,
  getStateColor,
  formatDate,
  getEventIcon,
  t,
  onUndoAction,
  onCancelOrder,
}: {
  order: CustomerOrder;
  expandedCylinder: string | null;
  setExpandedCylinder: (value: string | null) => void;
  getStateColor: (state: string) => string;
  formatDate: (value: string) => string;
  getEventIcon: (eventType: string) => string;
  t: ReturnType<typeof useTranslations>;
  onUndoAction: (cylinderId: string, historyEntryId: string, eventType: string) => void;
  onCancelOrder: (orderId: string) => void;
}) {
  const canCancel = order.status === 'Open' || order.status === 'ReadyForPickup';
  const durationText = formatDurationBetween(order.createdAt, order.completedAt ?? order.cancelledAt);

  return (
    <div className="border rounded-lg overflow-hidden bg-background">
      <div className="p-4 bg-muted/30 border-b space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">
              {t('order.title')}
            </div>
            <div className="text-xs text-muted-foreground">
              {t('pickup.createdAt')}: {formatDate(order.createdAt)}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStateColor(order.status)}`}>
              {t(`order.status.${order.status.toLowerCase()}`)}
            </span>
            {canCancel && (
              <button
                onClick={() => onCancelOrder(order.orderId)}
                className="px-3 py-1.5 rounded-lg border border-red-300 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/30"
              >
                {t('dashboard.cancelOrder')}
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-2 text-sm md:grid-cols-4">
          <OrderMeta label={t('dashboard.orderFulfillment')} value={order.fulfillmentMethod === 'Shipping' ? t('pickup.filters.shipping') : t('pickup.filters.pickup')} />
          <OrderMeta label={t('dashboard.orderShipping')} value={order.fulfillmentMethod === 'Shipping' ? (order.shippingPaid ? t('dashboard.paid') : t('dashboard.unpaid')) : t('dashboard.notApplicable')} />
          <OrderMeta label={t('dashboard.orderDeadline')} value={formatOrderDeadline(order.createdAt, order.status, t)} />
          <OrderMeta label={t('dashboard.orderDuration')} value={durationText ?? t('dashboard.inProgress')} />
        </div>

        {order.cancellationNotes && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">
            {order.cancellationNotes}
          </div>
        )}
      </div>

      <div className="divide-y">
        {order.cylinders.map((cylinder) => {
          const expandedKey = `${order.orderId}:${cylinder.cylinderId}`;

          return (
            <div key={expandedKey}>
              <button
                onClick={() => setExpandedCylinder(expandedCylinder === expandedKey ? null : expandedKey)}
                className="w-full p-4 flex items-center justify-between hover:bg-muted/30 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center text-primary font-mono text-sm font-bold">
                    #{cylinder.sequentialNumber}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStateColor(cylinder.state)}`}>
                    {t(`cylinder.status.${cylinder.state.toLowerCase()}`)}
                  </span>
                  <span className="text-lg">{expandedCylinder === expandedKey ? '▼' : '▶'}</span>
                </div>
              </button>

              {expandedCylinder === expandedKey && (
                <CylinderTimeline
                  history={cylinder.history}
                  formatDate={formatDate}
                  getEventIcon={getEventIcon}
                  t={t}
                  onUndoAction={(historyEntryId, eventType) => {
                    onUndoAction(cylinder.cylinderId, historyEntryId, eventType);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OrderMeta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

// Timeline component for cylinder history
function CylinderTimeline({
  history,
  formatDate,
  getEventIcon,
  t,
  inline = false,
  onUndoAction,
}: {
  history: Array<{ id: string; eventType: string; details?: string; timestamp: string }>;
  formatDate: (d: string) => string;
  getEventIcon: (e: string) => string;
  t: (key: string) => string;
  inline?: boolean;
  onUndoAction?: (historyEntryId: string, eventType: string) => void;
}) {
  if (history.length === 0) {
    return (
      <div className={`text-center text-muted-foreground py-4 ${!inline ? 'px-4 pb-4' : ''}`}>
        {t('dashboard.noHistory')}
      </div>
    );
  }

  const undoneIds = new Set(
    history
      .filter((item) => item.eventType === 'ActionUndone')
      .map((item) => extractUndoneHistoryEntryId(item.details))
      .filter((value): value is string => Boolean(value))
  );

  const latestUndoableActiveId = history.find((item) =>
    item.eventType !== 'ActionUndone' &&
    !undoneIds.has(item.id) &&
    ['Delivered', 'MarkedReady', 'ProblemReported'].includes(item.eventType)
  )?.id;

  return (
    <div className={!inline ? 'border-t bg-muted/20 px-4 py-4' : ''}>
      <div className="relative">
      <div className="absolute bottom-2 left-[15px] top-2 w-px bg-border" />
      <div className="space-y-4">
      {history.map((item) => {
        const canUndo =
          item.id === latestUndoableActiveId &&
          !!onUndoAction;

        return (
        <div key={item.id} className="relative flex gap-3">
          <div className="z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-background text-base">
            {getEventIcon(item.eventType)}
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="font-medium">
              {t(`dashboard.events.${item.eventType}`)}
            </div>
            {item.details && (
              <div className="text-sm text-muted-foreground break-words">
                {formatHistoryDetails(item, t)}
              </div>
            )}
            <div className="text-xs text-muted-foreground">
              {formatDate(item.timestamp)}
            </div>
            {canUndo && (
              <button
                onClick={() => onUndoAction?.(item.id, item.eventType)}
                className="mt-1 text-xs font-medium text-muted-foreground underline hover:text-foreground"
              >
                {t('dashboard.deleteAction')}
              </button>
            )}
          </div>
        </div>
      )})}
      </div>
      </div>
    </div>
  );
}

function extractUndoneHistoryEntryId(details?: string): string | null {
  if (!details) return null;

  const match = details.match(/\|\|UNDO:([0-9a-fA-F-]{36})\|\|/);
  return match?.[1] ?? null;
}

function cleanHistoryDetails(details?: string): string {
  if (!details) return '';
  return details.replace(/\s*\|\|UNDO:[0-9a-fA-F-]{36}\|\|/, '').trim();
}

function formatHistoryDetails(
  item: { eventType: string; details?: string },
  t: (key: string) => string
): string {
  const details = cleanHistoryDetails(item.details);

  if (item.eventType !== 'ActionUndone' || !details) {
    return details;
  }

  return details
    .replace('Delivered', t('dashboard.events.Delivered'))
    .replace('MarkedReady', t('dashboard.events.MarkedReady'))
    .replace('ProblemReported', t('dashboard.events.ProblemReported'))
    .replace('OrderCancelled', t('dashboard.events.OrderCancelled'))
    .replace('LabelAssigned', t('dashboard.events.LabelAssigned'))
    .replace('Received', t('dashboard.events.Received'));
}

function formatDurationBetween(startDate: string, endDate?: string): string | null {
  if (!endDate) return null;

  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const totalMinutes = Math.max(0, Math.floor((end - start) / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}

function formatOrderDeadline(
  createdAt: string,
  status: string,
  t: ReturnType<typeof useTranslations>
): string {
  if (status === 'Completed' || status === 'Cancelled') {
    return t('dashboard.closed');
  }

  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
  const days = Math.floor(elapsedMinutes / 1440);
  const hours = Math.floor((elapsedMinutes % 1440) / 60);

  if (days > 0) {
    return `${days}d ${hours}h`;
  }

  return `${hours}h`;
}

function cleanProblemNotes(notes?: string): string {
  if (!notes) return '';

  return notes.replace(/^\[[^\]]+\]\s*/, '').trim();
}

function ProblemCylinderCard({
  cylinder,
  t,
  formatDate,
  onViewHistory,
}: {
  cylinder: ProblemCylinder;
  t: ReturnType<typeof useTranslations>;
  formatDate: (value: string) => string;
  onViewHistory: (cylinderId: string) => Promise<void>;
}) {
  return (
    <div className="border rounded-lg bg-background p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center text-red-600 dark:text-red-300 font-mono text-sm font-bold">
            #{cylinder.sequentialNumber}
          </div>
        </div>
        <span className="px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300">
          {t('cylinder.status.problem')}
        </span>
      </div>

      <div className="grid gap-2 text-sm md:grid-cols-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            {t('customer.title')}
          </div>
          <div className="font-medium">
            {cylinder.customerName || t('dashboard.problems.customerUnknown')}
          </div>
          <div className="text-xs text-muted-foreground">
            {cylinder.customerPhone || '-'}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            {t('order.title')}
          </div>
          <div className="font-medium">
            {cylinder.orderStatus
              ? t(`order.status.${cylinder.orderStatus.toLowerCase()}`)
              : t('dashboard.problems.orderUnknown')}
          </div>
          <div className="text-xs text-muted-foreground">
            {formatDate(cylinder.createdAt)}
          </div>
        </div>
      </div>

      {cleanProblemNotes(cylinder.occurrenceNotes) && (
        <div className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
          {cleanProblemNotes(cylinder.occurrenceNotes)}
        </div>
      )}

      <div className="flex justify-end">
        <button
          onClick={() => void onViewHistory(cylinder.cylinderId)}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90 text-sm font-medium"
        >
          {t('dashboard.problems.viewHistory')}
        </button>
      </div>
    </div>
  );
}
