import React, { useState, useEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Package, Layers, Calculator, Equal, Plus, RotateCw } from 'lucide-react';
import Button from '@/common/buttons/Button';
import { getRawMaterialStockBreakdownApi } from '@/lib/fetcher';

const roundQty = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;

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

function UnitTag({ unit }) {
  if (!unit || unit === 'No Unit') return null;
  return (
    <span className="text-xs font-medium text-slate-500 ml-1 uppercase tracking-wide">
      {unit}
    </span>
  );
}

/**
 * Displays how a planned component's available stock (direct + Sub-BOM) and net order requirement are calculated.
 */
export default function StockBreakdownModal({ open, item, isReserved, queryPayload, onClose }) {
  const titleId = useId();
  const itemId = item?.productId || null;
  const hasSubStock = Boolean(item && item.subAssemblyStock > 0);
  const hasReserved = Boolean(isReserved && item && item.reservedQuantity > 0);
  const needsBreakdownFetch = hasSubStock || hasReserved;

  const [shouldRender, setShouldRender] = useState(open);
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevItemId, setPrevItemId] = useState(itemId);

  const [breakdown, setBreakdown] = useState([]);
  const [reservedBreakdown, setReservedBreakdown] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  if (open !== prevOpen || itemId !== prevItemId) {
    setPrevOpen(open);
    setPrevItemId(itemId);
    if (open) {
      setShouldRender(true);
      setIsAnimatingOut(false);
      setBreakdown([]);
      setReservedBreakdown([]);
      setErrorMsg(null);
    } else if (shouldRender) {
      setIsAnimatingOut(true);
    }
  }

  const fetchBreakdown = useCallback(async (isActive = () => true) => {
    if (!itemId || !queryPayload?.products?.length) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await getRawMaterialStockBreakdownApi({
        products: queryPayload.products,
        isReserved: queryPayload.isReserved,
        targetProductId: itemId
      });
      if (!isActive()) return;
      if (res.data?.success) {
        setBreakdown(res.data.data?.subAssemblyBreakdown || []);
        setReservedBreakdown(res.data.data?.reservedBreakdown || []);
      } else {
        setErrorMsg(res.error?.message || res.data?.message || 'Failed to load stock breakdown.');
      }
    } catch (err) {
      console.error(err);
      if (isActive()) {
        setErrorMsg('Failed to load stock breakdown.');
      }
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }, [itemId, queryPayload]);

  useEffect(() => {
    if (open || !shouldRender) return undefined;
    const timer = setTimeout(() => {
      setShouldRender(false);
      setBreakdown([]);
      setReservedBreakdown([]);
      setErrorMsg(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [open, shouldRender]);

  useEffect(() => {
    if (!open || !itemId || !needsBreakdownFetch) return undefined;
    let active = true;
    const isActive = () => active;
    Promise.resolve().then(() => {
      if (active) fetchBreakdown(isActive);
    });
    return () => {
      active = false;
    };
  }, [open, itemId, needsBreakdownFetch, fetchBreakdown]);

  useEffect(() => {
    if (!shouldRender) return undefined;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = 'hidden';
    document.body.style.paddingRight = `${scrollbarWidth}px`;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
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
  }, [shouldRender, onClose]);

  if (!shouldRender || !item) return null;
  const root = getModalRoot();
  if (!root) return null;

  const totalStock = roundQty((item.actualStock || 0) + (item.subAssemblyStock || 0));

  return createPortal(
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
        className={`app-modal-panel bg-white shadow-2xl rounded-xl sm:rounded-2xl border border-grey-border ${isAnimatingOut ? 'animate-modal-panel-out' : 'animate-modal-panel'} max-w-4xl w-full max-h-[90vh] flex flex-col`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-grey-border px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-grey-border bg-grey-bg">
              <Package className="h-5 w-5 text-primary" strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-grey-text-strong">Stock Calculation Breakdown</h2>
              <p className="text-xs text-grey-muted mt-0.5 truncate">
                {item.productName}
                {item.productCode ? ` (${item.productCode})` : ''}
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
          <div className="flex flex-col gap-5">
            {/* Stock Summary Formula */}
            <div className="bg-white rounded-lg border border-grey-border shadow-sm p-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="flex-1 rounded-lg border border-grey-border bg-gray-50/60 px-4 py-3 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-grey-muted">
                    Direct Stock
                  </p>
                  <p className="text-lg font-bold text-grey-text-strong mt-1 tabular-nums">
                    {item.actualStock}
                    <UnitTag unit={item.unit} />
                  </p>
                  <p className="text-[11px] text-grey-muted mt-0.5 truncate">
                    {item.productCode || item.productName}
                  </p>
                </div>

                <div className="flex items-center justify-center text-grey-muted shrink-0">
                  <Plus className="w-4 h-4" />
                </div>

                <div className="flex-1 rounded-lg border border-grey-border bg-gray-50/60 px-4 py-3 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-grey-muted">
                    Sub-BOM Stock
                  </p>
                  <p className="text-lg font-bold text-grey-text-strong mt-1 tabular-nums">
                    {item.subAssemblyStock}
                    <UnitTag unit={item.unit} />
                  </p>
                  <p className="text-[11px] text-grey-muted mt-0.5">
                    {hasSubStock
                      ? (breakdown.length > 0
                        ? `From ${breakdown.length} parent ${breakdown.length === 1 ? 'BOM' : 'BOMs'}`
                        : 'Covered by parent sub-BOM')
                      : 'No parent sub-BOM stock'}
                  </p>
                </div>

                <div className="flex items-center justify-center text-grey-muted shrink-0">
                  <Equal className="w-4 h-4" />
                </div>

                <div className="flex-1 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    Total Available
                  </p>
                  <p className="text-lg font-bold text-grey-text-strong mt-1 tabular-nums">
                    {totalStock}
                    <UnitTag unit={item.unit} />
                  </p>
                  <p className="text-[11px] text-grey-muted mt-0.5 tabular-nums">
                    {item.actualStock} + {item.subAssemblyStock} = {totalStock}
                  </p>
                </div>
              </div>
            </div>

            {/* Sub-BOM Breakdown Table */}
            {hasSubStock ? (
              <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-grey-muted" />
                    <h3 className="text-sm font-semibold text-grey-text-strong">
                      Sub-BOM Stock Sources
                    </h3>
                  </div>
                  {!isLoading && !errorMsg && (
                    <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                      {breakdown.length} {breakdown.length === 1 ? 'Source' : 'Sources'}
                    </span>
                  )}
                </div>
                {isLoading ? (
                  <div className="p-5 space-y-3 animate-pulse">
                    <div className="h-8 bg-gray-200 rounded w-full" />
                    <div className="h-8 bg-gray-200 rounded w-full" />
                  </div>
                ) : errorMsg ? (
                  <div className="p-6 text-center flex flex-col items-center gap-3">
                    <p className="text-sm font-medium text-danger-dark">{errorMsg}</p>
                    <Button variant="secondary" size="sm" icon={RotateCw} text="Retry" onClick={() => fetchBreakdown()} />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead className="bg-gray-50/50 text-xs font-medium text-grey-muted uppercase tracking-wider">
                        <tr>
                          <th className="px-5 py-3 border-b border-grey-border">Parent Sub-Product</th>
                          <th className="px-4 py-3 border-b border-grey-border text-center">Parent Stock</th>
                          <th className="px-4 py-3 border-b border-grey-border text-center">Qty / Unit</th>
                          <th className="px-5 py-3 border-b border-grey-border text-center">Stock Covered</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-grey-border">
                        {breakdown.map((src, idx) => (
                          <tr key={`${src.productId}-${idx}`} className="hover:bg-gray-50/60 transition-colors">
                            <td className="px-5 py-3 whitespace-normal min-w-[200px]">
                              <div className="font-semibold text-grey-text-strong">
                                {src.productName}
                                {src.productCode && (
                                  <span className="text-xs font-normal text-grey-muted ml-1">
                                    ({src.productCode})
                                  </span>
                                )}
                              </div>
                              {src.steps && src.steps.length > 1 && (
                                <div className="text-[11px] text-grey-muted mt-0.5">
                                  via{' '}
                                  {src.steps
                                    .map((s) => `${s.productName} (×${s.quantity})`)
                                    .join(' → ')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center tabular-nums">
                              <span className="font-semibold text-grey-text-strong">{src.stockQuantity}</span>
                              <UnitTag unit={src.unit} />
                            </td>
                            <td className="px-4 py-3 text-center tabular-nums font-medium text-grey-muted">
                              × {src.multiplier}
                            </td>
                            <td className="px-5 py-3 text-center tabular-nums">
                              <span className="font-bold text-grey-text-strong">{src.coveredQuantity}</span>
                              <UnitTag unit={item.unit} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-gray-50/70 border-t border-grey-border">
                        <tr>
                          <td colSpan={3} className="px-5 py-2.5 text-xs font-semibold text-grey-muted text-right uppercase tracking-wider">
                            Sub-BOM Total ({item.actualStock} direct + {item.subAssemblyStock} sub-BOM = {totalStock})
                          </td>
                          <td className="px-5 py-2.5 text-center tabular-nums">
                            <span className="font-bold text-primary">{item.subAssemblyStock}</span>
                            <UnitTag unit={item.unit} />
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-grey-border p-5 text-center">
              <p className="text-sm font-medium text-grey-text-strong">
                No parent sub-product stock is covering this item.
              </p>
              <p className="text-xs text-grey-muted mt-1">
                All {item.actualStock}
                {item.unit && item.unit !== 'No Unit' ? ` ${item.unit}` : ''} available stock comes directly from{' '}
                <span className="font-medium text-grey-text-strong">{item.productName}</span> inventory.
              </p>
            </div>
            )}

            {/* Reserved Stock Sources (when Consider Reserved Stock is ON) */}
            {hasReserved && (
              <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-semibold text-grey-text-strong">
                      Reserved Stock Sources (All BOM Identifiers)
                    </h3>
                  </div>
                  {!isLoading && !errorMsg && (
                    <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                      {reservedBreakdown.length} {reservedBreakdown.length === 1 ? 'BOM' : 'BOMs'}
                    </span>
                  )}
                </div>
                {isLoading ? (
                  <div className="p-5 space-y-3 animate-pulse">
                    <div className="h-8 bg-gray-200 rounded w-full" />
                  </div>
                ) : errorMsg ? (
                  <div className="p-5 text-center text-sm text-danger-dark">{errorMsg}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead className="bg-gray-50/50 text-xs font-medium text-grey-muted uppercase tracking-wider">
                        <tr>
                          <th className="px-5 py-3 border-b border-grey-border">Main Product / BOM</th>
                          <th className="px-4 py-3 border-b border-grey-border">Identifier</th>
                          <th className="px-4 py-3 border-b border-grey-border text-center">Stock / Unit</th>
                          <th className="px-4 py-3 border-b border-grey-border text-center">Qty / Unit</th>
                          <th className="px-5 py-3 border-b border-grey-border text-center">Reserved</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-grey-border">
                        {reservedBreakdown.map((rb, idx) => (
                          <tr key={`${rb.bomId}-${idx}`} className="hover:bg-gray-50/60 transition-colors">
                            <td className="px-5 py-3 whitespace-normal min-w-[180px]">
                              <div className="font-semibold text-grey-text-strong">
                                {rb.mainProductName}
                                {rb.mainProductCode && (
                                  <span className="text-xs font-normal text-grey-muted ml-1">
                                    ({rb.mainProductCode})
                                  </span>
                                )}
                              </div>
                              {rb.viaPath && rb.viaPath.length > 0 && (
                                <div className="text-[11px] text-grey-muted mt-0.5">
                                  via {rb.viaPath.map((v) => `${v.productName} (×${v.quantity})`).join(' → ')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-normal min-w-[160px]">
                              <div className="font-medium text-grey-text-strong">
                                {rb.identifierName}
                                {rb.identifierCode && (
                                  <span className="text-xs font-normal text-grey-muted ml-1">
                                    ({rb.identifierCode})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center tabular-nums">
                              <span className="font-semibold text-grey-text-strong">{rb.identifierSets}</span>
                              <UnitTag unit={rb.identifierUnit} />
                            </td>
                            <td className="px-4 py-3 text-center tabular-nums font-medium text-grey-muted">
                              × {rb.multiplier}
                            </td>
                            <td className="px-5 py-3 text-center tabular-nums">
                              <span className="font-bold text-primary">{rb.reservedQuantity}</span>
                              <UnitTag unit={item.unit} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Final Net Order Formula */}
            <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-grey-muted" />
                  <h3 className="text-sm font-semibold text-grey-text-strong">Needs To Order Calculation</h3>
                </div>
                <span className="text-[11px] font-medium text-grey-muted bg-white border border-grey-border px-2.5 py-0.5 rounded-full">
                  {isReserved ? 'Reserved Stock Considered' : 'Reserved Stock Ignored'}
                </span>
              </div>
              <div className="px-5 py-4 divide-y divide-grey-border/70 text-sm">
                <div className="flex items-center justify-between py-2">
                  <span className="text-grey-muted">Gross Required Quantity</span>
                  <span className="font-semibold text-grey-text-strong tabular-nums">
                    {item.requiredQuantity}
                    <UnitTag unit={item.unit} />
                  </span>
                </div>
                {item.reservedQuantity > 0 && (
                  <div className="flex items-center justify-between py-2">
                    <span className="text-grey-muted">+ Reserved Stock (Identifier)</span>
                    <span className="font-semibold text-primary tabular-nums">
                      + {item.reservedQuantity}
                      <UnitTag unit={item.unit} />
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between py-2">
                  <span className="text-grey-muted">
                    - Total Available Stock ({item.actualStock} + {item.subAssemblyStock})
                  </span>
                  <span className="font-semibold text-grey-text-strong tabular-nums">
                    - {totalStock}
                    <UnitTag unit={item.unit} />
                  </span>
                </div>
                <div className="flex items-center justify-between pt-3 pb-1">
                  <span className="font-semibold text-grey-text-strong">= Needs To Order</span>
                  <span
                    className={`font-bold px-2.5 py-1 rounded-md text-xs tabular-nums ${item.needsToOrder > 0
                      ? 'bg-danger-main/10 text-danger-main'
                      : 'bg-success-main/10 text-success-main'
                      }`}
                  >
                    {item.needsToOrder}
                    <UnitTag unit={item.unit} />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-grey-border px-6 py-4 bg-white rounded-b-xl sm:rounded-b-2xl">
          <Button variant="secondary" text="Close" onClick={onClose} />
        </div>
      </div>
    </div>,
    root
  );
}
