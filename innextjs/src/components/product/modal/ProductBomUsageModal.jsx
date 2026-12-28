import React, { useState, useEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Layers, Package, Eye, RotateCw } from 'lucide-react';
import Button from '@/common/buttons/Button';
import { getProductBomUsageApi } from '@/lib/fetcher';
import { usePermission } from '@/hooks/usePermission';
import BomDetailModal from '@/components/bom/modal/BomDetailModal';

function getModalRoot() {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'modal-root';
    document.body.appendChild(root);
  }
  return root;
}

export default function ProductBomUsageModal({ open, product, onClose }) {
  const titleId = useId();
  const { canRead: canReadBom } = usePermission('bom');
  const productId = product?.id || null;

  const [shouldRender, setShouldRender] = useState(open);
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevProductId, setPrevProductId] = useState(productId);

  const [usageData, setUsageData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [viewBomId, setViewBomId] = useState(null);

  if (open !== prevOpen || productId !== prevProductId) {
    setPrevOpen(open);
    setPrevProductId(productId);
    if (open) {
      setShouldRender(true);
      setIsAnimatingOut(false);
      setErrorMsg(null);
      setViewBomId(null);
    } else if (shouldRender) {
      setIsAnimatingOut(true);
      setViewBomId(null);
    }
  }

  const fetchUsage = useCallback(async (targetId, isActive = () => true) => {
    if (!targetId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await getProductBomUsageApi(targetId);
      if (!isActive()) return;
      if (res.data?.success) {
        setUsageData(res.data.data);
      } else {
        setErrorMsg(res.error?.message || res.data?.message || 'Failed to load BOM usage.');
      }
    } catch (err) {
      console.error(err);
      if (isActive()) {
        setErrorMsg('Failed to load BOM usage.');
      }
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open || !shouldRender) return undefined;
    const timer = setTimeout(() => {
      setShouldRender(false);
      setUsageData(null);
      setErrorMsg(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [open, shouldRender]);

  useEffect(() => {
    if (!open || !productId) return undefined;
    let active = true;
    const isActive = () => active;

    Promise.resolve().then(() => {
      if (!active) return;
      setUsageData(null);
      fetchUsage(productId, isActive);
    });

    return () => {
      active = false;
    };
  }, [open, productId, fetchUsage]);

  useEffect(() => {
    if (!shouldRender) return undefined;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = 'hidden';
    document.body.style.paddingRight = `${scrollbarWidth}px`;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !viewBomId) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [shouldRender, onClose, viewBomId]);

  if (!shouldRender) return null;
  const root = getModalRoot();
  if (!root) return null;

  const displayProduct = usageData?.product || product;
  const unitLabel = displayProduct?.unit
    ? (displayProduct.unit.shortName || displayProduct.unit.name)
    : '';
  const asComponent = usageData?.asComponent || [];
  const asMainProduct = usageData?.asMainProduct || [];
  const totalUsages = asComponent.length + asMainProduct.length;

  return createPortal(
    <>
      <div className="app-modal-layer" role="presentation">
        <button
          type="button"
          className={`app-modal-backdrop ${isAnimatingOut ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop'}`}
          aria-label="Close dialog"
          onClick={onClose}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className={`app-modal-panel bg-white shadow-2xl rounded-xl sm:rounded-2xl border border-grey-border ${isAnimatingOut ? 'animate-modal-panel-out' : 'animate-modal-panel'} max-w-3xl w-full max-h-[90vh] flex flex-col`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-grey-border px-6 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-grey-border bg-grey-bg">
                <Layers className="h-5 w-5 text-primary" strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <h2 id={titleId} className="text-lg font-bold text-grey-text-strong">BOM Usage</h2>
                <p className="text-xs text-grey-muted mt-0.5 truncate">
                  {displayProduct?.name || 'Product'}
                  {displayProduct?.code ? ` (${displayProduct.code})` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-ghost h-9 w-9 min-h-0 rounded-md p-0 flex items-center justify-center transition-colors hover:bg-grey-bg text-grey-muted hover:text-grey-text-strong shrink-0"
              onClick={onClose}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 bg-gray-50/50">
            {isLoading ? (
              <div className="flex flex-col gap-5 animate-pulse">
                <div className="bg-white p-5 rounded-lg border border-grey-border shadow-sm space-y-3">
                  <div className="h-4 w-44 bg-gray-200 rounded" />
                  <div className="h-10 w-full bg-gray-200 rounded" />
                  <div className="h-10 w-full bg-gray-200 rounded" />
                  <div className="h-10 w-full bg-gray-200 rounded" />
                </div>
              </div>
            ) : errorMsg ? (
              <div className="bg-white rounded-lg border border-grey-border p-8 text-center flex flex-col items-center gap-3">
                <p className="text-sm font-medium text-danger-dark">{errorMsg}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={RotateCw}
                  text="Retry"
                  onClick={() => fetchUsage(productId)}
                />
              </div>
            ) : totalUsages === 0 ? (
              <div className="bg-white rounded-lg border border-grey-border p-10 text-center flex flex-col items-center gap-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-grey-bg text-grey-muted">
                  <Layers className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-grey-text-strong mt-1">Not used in any BOM</p>
                <p className="text-xs text-grey-muted max-w-sm">
                  This product is not linked as a component or main product in any active BOM yet.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {asComponent.length > 0 && (
                  <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                    <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-grey-muted" />
                        <h3 className="text-sm font-semibold text-grey-text-strong">Used as Component in BOMs</h3>
                      </div>
                      <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        {asComponent.length} {asComponent.length === 1 ? 'BOM' : 'BOMs'}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-gray-50/50 text-xs font-medium text-grey-muted uppercase tracking-wider">
                          <tr>
                            <th className="px-5 py-3 border-b border-grey-border">BOM Name</th>
                            <th className="px-5 py-3 border-b border-grey-border">For Main Product</th>
                            <th className="px-5 py-3 border-b border-grey-border text-center">Qty Used</th>
                            {canReadBom && (
                              <th className="px-5 py-3 border-b border-grey-border text-center">View</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-grey-border">
                          {asComponent.map((row) => (
                            <tr
                              key={row.bomItemId}
                              className={`transition-colors ${row.isIdentifier ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-gray-50/50'}`}
                            >
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-grey-text-strong">{row.bomName}</span>
                                  {row.isIdentifier && (
                                    <span className="text-[10px] uppercase tracking-wider font-bold bg-primary text-white px-2 py-0.5 rounded">
                                      Identifier
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-5 py-3">
                                <span className="font-medium text-grey-text-strong">{row.mainProduct?.name || '-'}</span>
                                {row.mainProduct?.code && (
                                  <span className="text-xs text-grey-muted ml-1">({row.mainProduct.code})</span>
                                )}
                              </td>
                              <td className="px-5 py-3 text-center">
                                <span className="font-bold text-grey-text-strong text-[15px]">{row.quantity}</span>
                                {unitLabel && (
                                  <span className="text-xs font-medium text-slate-500 ml-1.5 uppercase tracking-wide">
                                    {unitLabel}
                                  </span>
                                )}
                              </td>
                              {canReadBom && (
                                <td className="px-5 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setViewBomId(row.bomId)}
                                    className="inline-flex items-center gap-1 rounded-md border border-grey-border bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/5 transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View</span>
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {asMainProduct.length > 0 && (
                  <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                    <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-grey-muted" />
                        <h3 className="text-sm font-semibold text-grey-text-strong">Own BOM (As Main Product)</h3>
                      </div>
                      <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        {asMainProduct.length} {asMainProduct.length === 1 ? 'BOM' : 'BOMs'}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-gray-50/50 text-xs font-medium text-grey-muted uppercase tracking-wider">
                          <tr>
                            <th className="px-5 py-3 border-b border-grey-border">BOM Name</th>
                            <th className="px-5 py-3 border-b border-grey-border text-center">Components</th>
                            {canReadBom && (
                              <th className="px-5 py-3 border-b border-grey-border text-center">View</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-grey-border">
                          {asMainProduct.map((row) => (
                            <tr key={row.bomId} className="hover:bg-gray-50/50 transition-colors">
                              <td className="px-5 py-3">
                                <span className="font-semibold text-grey-text-strong">{row.bomName}</span>
                              </td>
                              <td className="px-5 py-3 text-center">
                                <span className="font-semibold text-grey-text-strong">{row.itemsCount}</span>
                                <span className="text-xs text-grey-muted ml-1">items</span>
                              </td>
                              {canReadBom && (
                                <td className="px-5 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setViewBomId(row.bomId)}
                                    className="inline-flex items-center gap-1 rounded-md border border-grey-border bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/5 transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View</span>
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end border-t border-grey-border px-6 py-4 bg-gray-50 rounded-b-xl sm:rounded-b-2xl">
            <Button variant="secondary" onClick={onClose} text="Close" />
          </div>
        </div>
      </div>

      <BomDetailModal
        open={Boolean(viewBomId)}
        bomId={viewBomId}
        onClose={() => setViewBomId(null)}
      />
    </>,
    root
  );
}
