import React, { useState, useEffect, useId, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Layers, FileText, Package, ChevronRight, ChevronDown, RotateCw, Download, FileSpreadsheet } from 'lucide-react';
import Button from '@/common/buttons/Button';
import { getBomByIdApi } from '@/lib/fetcher';
import { toast } from 'sonner';
import { exportToExcel, exportToPdf } from '@/utils/exportUtils';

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

const formatQty = (value) => Math.round(Number(value || 0) * 1000000) / 1000000;

/**
 * Flatten nested sub-BOM branches into table rows while preventing circular loops.
 */
function buildBomTreeRows(
  items,
  parentPath,
  depth,
  parentMultiplier,
  ancestorProductIds,
  expandedKeys,
  subBomsById,
  loadingBomIds,
  bomErrorsById
) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const rows = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    const itemKey = item.id || `${item.product?.id || 'row'}-${idx}`;
    const nodeKey = parentPath ? `${parentPath}>${itemKey}` : itemKey;
    const productId = item.product?.id || null;
    const isCircular = Boolean(
      item.hasSubBom && productId && ancestorProductIds.has(productId)
    );
    const canExpand = Boolean(item.hasSubBom && item.subBomId && !isCircular);
    const isExpanded = canExpand && expandedKeys.has(nodeKey);
    const effectiveQuantity = parentMultiplier * Number(item.quantity ?? 0);

    rows.push({
      type: 'item',
      nodeKey,
      depth,
      item,
      canExpand,
      isCircular,
      isExpanded,
      effectiveQuantity,
    });

    if (!isExpanded) continue;

    const subBomId = item.subBomId;
    const subBom = subBomsById[subBomId];
    const subError = bomErrorsById[subBomId];
    const isLoadingSub = loadingBomIds.has(subBomId) && !subBom;

    if (isLoadingSub) {
      rows.push({ type: 'skeleton', nodeKey: `${nodeKey}>skel-1`, depth: depth + 1 });
      rows.push({ type: 'skeleton', nodeKey: `${nodeKey}>skel-2`, depth: depth + 1 });
    } else if (subError) {
      rows.push({
        type: 'error',
        nodeKey: `${nodeKey}>err`,
        depth: depth + 1,
        subBomId,
        message: subError,
      });
    } else if (subBom) {
      if (!subBom.items || subBom.items.length === 0) {
        rows.push({ type: 'empty', nodeKey: `${nodeKey}>empty`, depth: depth + 1 });
      } else {
        const nextAncestors = new Set(ancestorProductIds);
        if (productId) nextAncestors.add(productId);
        rows.push(
          ...buildBomTreeRows(
            subBom.items,
            nodeKey,
            depth + 1,
            effectiveQuantity,
            nextAncestors,
            expandedKeys,
            subBomsById,
            loadingBomIds,
            bomErrorsById
          )
        );
      }
    }
  }

  return rows;
}

export default function BomDetailModal({ open, bomId, onClose }) {
  const titleId = useId();
  const [shouldRender, setShouldRender] = useState(open);
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevBomId, setPrevBomId] = useState(bomId);

  const [bom, setBom] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const [subBomsById, setSubBomsById] = useState({});
  const [loadingBomIds, setLoadingBomIds] = useState(() => new Set());
  const [bomErrorsById, setBomErrorsById] = useState({});
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(null);
  const exportDropdownRef = useRef(null);

  if (open !== prevOpen || bomId !== prevBomId) {
    setPrevOpen(open);
    setPrevBomId(bomId);
    if (open) {
      setShouldRender(true);
      setIsAnimatingOut(false);
      setExpandedKeys(new Set());
      setSubBomsById({});
      setLoadingBomIds(new Set());
      setBomErrorsById({});
      setExportMenuOpen(false);
    } else if (shouldRender) {
      setIsAnimatingOut(true);
      setExportMenuOpen(false);
    }
  }

  useEffect(() => {
    if (open || !shouldRender) return undefined;
    const timer = setTimeout(() => {
      setShouldRender(false);
      setBom(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [open, shouldRender]);

  useEffect(() => {
    if (!open || !bomId) return undefined;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      setIsLoading(true);
      setBom(null);
      try {
        const res = await getBomByIdApi(bomId);
        if (active && res.data?.success) {
          setBom(res.data.data);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setIsLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [open, bomId]);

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
        if (exportMenuOpen) {
          setExportMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    const onMouseDown = (e) => {
      if (exportMenuOpen && exportDropdownRef.current && !exportDropdownRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [shouldRender, onClose, exportMenuOpen]);

  const fetchSubBom = useCallback(async (targetBomId) => {
    if (!targetBomId) return;
    setLoadingBomIds((prev) => {
      if (prev.has(targetBomId)) return prev;
      const next = new Set(prev);
      next.add(targetBomId);
      return next;
    });
    setBomErrorsById((prev) => {
      if (!prev[targetBomId]) return prev;
      const next = { ...prev };
      delete next[targetBomId];
      return next;
    });

    try {
      const res = await getBomByIdApi(targetBomId);
      if (res.data?.success) {
        setSubBomsById((prev) => ({ ...prev, [targetBomId]: res.data.data }));
      } else {
        setBomErrorsById((prev) => ({
          ...prev,
          [targetBomId]: res.error?.message || res.data?.message || 'Failed to load sub-BOM.',
        }));
      }
    } catch (err) {
      console.error(err);
      setBomErrorsById((prev) => ({
        ...prev,
        [targetBomId]: 'Failed to load sub-BOM.',
      }));
    } finally {
      setLoadingBomIds((prev) => {
        if (!prev.has(targetBomId)) return prev;
        const next = new Set(prev);
        next.delete(targetBomId);
        return next;
      });
    }
  }, []);

  const toggleExpandNode = useCallback((nodeKey, subBomId) => {
    const isCurrentlyExpanded = expandedKeys.has(nodeKey);
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) {
        next.delete(nodeKey);
      } else {
        next.add(nodeKey);
      }
      return next;
    });

    if (!isCurrentlyExpanded && subBomId && !subBomsById[subBomId] && !loadingBomIds.has(subBomId)) {
      fetchSubBom(subBomId);
    }
  }, [expandedKeys, fetchSubBom, loadingBomIds, subBomsById]);

  const flattenedRows = useMemo(() => {
    if (!bom?.items) return [];
    const rootAncestors = new Set();
    if (bom.product?.id) rootAncestors.add(bom.product.id);
    return buildBomTreeRows(
      bom.items,
      '',
      0,
      1,
      rootAncestors,
      expandedKeys,
      subBomsById,
      loadingBomIds,
      bomErrorsById
    );
  }, [bom, expandedKeys, subBomsById, loadingBomIds, bomErrorsById]);

  const exportableRows = useMemo(
    () => flattenedRows.filter((row) => row.type === 'item'),
    [flattenedRows]
  );

  const isAnySubBomLoading = loadingBomIds.size > 0;
  const canExport = !isLoading && Boolean(bom) && exportableRows.length > 0 && !isAnySubBomLoading && isExporting === null;

  const handleExport = useCallback(async (type) => {
    setExportMenuOpen(false);
    if (!bom || exportableRows.length === 0) {
      toast.error('Nothing to export.');
      return;
    }
    if (isAnySubBomLoading) {
      toast.error('Please wait for expanded sub-BOMs to finish loading.');
      return;
    }

    setIsExporting(type);
    try {
      const exportData = exportableRows.map((row) => {
        const { item } = row;
        const unitLabel = item.product?.unit
          ? (item.product.unit.shortName || item.product.unit.name)
          : '';
        const indent = row.depth > 0 ? `${'    '.repeat(row.depth)}-> ` : '';
        const tags = [];
        if (item.isIdentifier) tags.push('Identifier');
        if (row.isExpanded) tags.push('Sub-BOM (Open)');
        else if (item.hasSubBom) tags.push('Sub-BOM');

        return {
          level: row.depth === 0 ? 'Main' : `Sub L${row.depth}`,
          product: `${indent}${item.product?.name || '-'}`,
          code: item.product?.code || '-',
          type: tags.join(', ') || '-',
          quantity: `${formatQty(row.effectiveQuantity)}${unitLabel ? ` ${unitLabel}` : ''}`,
          isHighlighted: Boolean(item.isIdentifier || row.isExpanded),
        };
      });

      const exportColumns = [
        { header: 'Level', key: 'level', width: 12, pdfWidth: 48 },
        {
          header: 'Product',
          key: 'product',
          width: 44,
          align: 'left',
          style: (_val, row) => (row.isHighlighted ? { bold: true } : undefined),
        },
        { header: 'Code', key: 'code', width: 18, pdfWidth: 75 },
        { header: 'Type', key: 'type', width: 22, pdfWidth: 95 },
        {
          header: 'Quantity',
          key: 'quantity',
          width: 16,
          pdfWidth: 80,
          style: () => ({ bold: true }),
        },
      ];

      const bomSlug = (bom.name || 'bom')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'bom';

      const mainUnit = bom.product?.unit
        ? (bom.product.unit.shortName || bom.product.unit.name)
        : '';
      const mainProductLabel = bom.product?.name
        ? `${bom.product.name}${bom.product.code ? ` (${bom.product.code})` : ''}${mainUnit ? ` - ${mainUnit}` : ''}`
        : '-';

      const exportOptions = {
        fileNamePrefix: `bom-${bomSlug}`,
        sheetName: 'BOM Details',
        title: 'Bill of Materials (BOM)',
        meta: [
          { label: 'BOM Name', value: bom.name || '-' },
          { label: 'Main Product', value: mainProductLabel },
        ],
        columns: exportColumns,
        data: exportData,
      };

      if (type === 'pdf') {
        await exportToPdf(exportOptions);
      } else {
        await exportToExcel(exportOptions);
      }
    } catch (err) {
      console.error(err);
      toast.error(`Failed to export ${type === 'pdf' ? 'PDF' : 'Excel'} file.`);
    } finally {
      setIsExporting(null);
    }
  }, [bom, exportableRows, isAnySubBomLoading]);

  if (!shouldRender) return null;
  const root = getModalRoot();
  if (!root) return null;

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
        className={`app-modal-panel bg-white shadow-2xl rounded-xl sm:rounded-2xl border border-grey-border ${isAnimatingOut ? 'animate-modal-panel-out' : 'animate-modal-panel'} max-w-3xl w-full max-h-[90vh] flex flex-col`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-grey-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-grey-border bg-grey-bg">
              <Layers className="h-5 w-5 text-primary" strokeWidth={2.5} />
            </div>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-grey-text-strong">BOM Details</h2>
              <p className="text-xs text-grey-muted mt-0.5">View components and nested sub-product BOMs</p>
            </div>
          </div>
          <button
            type="button"
            className="btn-ghost h-9 w-9 min-h-0 rounded-md p-0 flex items-center justify-center transition-colors hover:bg-grey-bg text-grey-muted hover:text-grey-text-strong"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 bg-gray-50/50">
          {isLoading ? (
            <div className="flex flex-col gap-6 animate-pulse">
              <div className="bg-white p-5 rounded-lg border border-grey-border shadow-sm">
                <div className="h-4 w-32 bg-gray-200 rounded mb-4"></div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="h-3 w-20 bg-gray-200 rounded mb-2"></div>
                    <div className="h-5 w-40 bg-gray-200 rounded"></div>
                  </div>
                  <div>
                    <div className="h-3 w-24 bg-gray-200 rounded mb-2"></div>
                    <div className="h-5 w-48 bg-gray-200 rounded"></div>
                  </div>
                </div>
              </div>
              <div className="bg-white p-5 rounded-lg border border-grey-border shadow-sm">
                <div className="h-4 w-40 bg-gray-200 rounded mb-4"></div>
                <div className="flex flex-col gap-3">
                  <div className="h-10 w-full bg-gray-200 rounded"></div>
                  <div className="h-10 w-full bg-gray-200 rounded"></div>
                </div>
              </div>
            </div>
          ) : bom ? (
            <div className="flex flex-col gap-6">
              {/* General Information */}
              <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-grey-muted" />
                  <h3 className="text-sm font-semibold text-grey-text-strong">General Information</h3>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-medium text-grey-muted uppercase tracking-wider mb-1">BOM Name</p>
                    <p className="text-sm font-semibold text-grey-text-strong">{bom.name}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-grey-muted uppercase tracking-wider mb-1">Main Product</p>
                    <p className="text-sm font-semibold text-grey-text-strong">
                      {bom.product?.name} {bom.product?.code ? <span className="text-grey-muted font-normal">({bom.product.code})</span> : ''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Components List */}
              <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-grey-border bg-gray-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-grey-muted" />
                    <h3 className="text-sm font-semibold text-grey-text-strong">Components</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {expandedKeys.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedKeys(new Set())}
                        className="text-xs font-medium text-grey-muted hover:text-grey-text-strong px-2 py-0.5 rounded border border-grey-border bg-white transition-colors"
                      >
                        Collapse all
                      </button>
                    )}
                    <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                      {bom.items?.length || 0} Items
                    </span>
                  </div>
                </div>
                {bom.items && bom.items.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead className="bg-gray-50/50 text-xs font-medium text-grey-muted uppercase tracking-wider">
                        <tr>
                          <th className="px-5 py-3 border-b border-grey-border w-2/3">Product</th>
                          <th className="px-5 py-3 border-b border-grey-border w-1/3 text-center">Quantity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-grey-border">
                        {flattenedRows.map((row) => {
                          const indentPx = 20 + row.depth * 24;

                          if (row.type === 'skeleton') {
                            return (
                              <tr key={row.nodeKey} className="bg-gray-50/70">
                                <td className="py-2.5 pr-5" style={{ paddingLeft: `${indentPx}px` }}>
                                  <div className="flex items-center gap-2 animate-pulse">
                                    <div className="w-4 h-4 rounded bg-gray-200 shrink-0" />
                                    <div className="h-3.5 w-36 rounded bg-gray-200" />
                                  </div>
                                </td>
                                <td className="px-5 py-2.5 text-center">
                                  <div className="h-3.5 w-12 rounded bg-gray-200 mx-auto animate-pulse" />
                                </td>
                              </tr>
                            );
                          }

                          if (row.type === 'error') {
                            return (
                              <tr key={row.nodeKey} className="bg-danger-bg/30">
                                <td colSpan={2} className="py-2.5 pr-5 text-xs text-danger-dark" style={{ paddingLeft: `${indentPx}px` }}>
                                  <div className="flex items-center gap-2">
                                    <span>{row.message}</span>
                                    <button
                                      type="button"
                                      onClick={() => fetchSubBom(row.subBomId)}
                                      className="inline-flex items-center gap-1 font-semibold underline hover:no-underline"
                                    >
                                      <RotateCw className="w-3 h-3" />
                                      Retry
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          if (row.type === 'empty') {
                            return (
                              <tr key={row.nodeKey} className="bg-gray-50/60">
                                <td colSpan={2} className="py-2.5 pr-5 text-xs text-grey-muted italic" style={{ paddingLeft: `${indentPx}px` }}>
                                  No components in this sub-BOM.
                                </td>
                              </tr>
                            );
                          }

                          const { item } = row;
                          const unitLabel = item.product?.unit ? (item.product.unit.shortName || item.product.unit.name) : '';

                          return (
                            <tr
                              key={row.nodeKey}
                              onClick={row.canExpand ? () => toggleExpandNode(row.nodeKey, item.subBomId) : undefined}
                              className={`transition-colors ${
                                item.isIdentifier
                                  ? 'bg-primary/5 hover:bg-primary/10'
                                  : row.depth > 0
                                    ? 'bg-gray-50/60 hover:bg-gray-100/70'
                                    : 'hover:bg-gray-50/50'
                              } ${row.canExpand ? 'cursor-pointer' : ''}`}
                            >
                              <td className="py-3 pr-5" style={{ paddingLeft: `${indentPx}px` }}>
                                <div className="flex items-center gap-2">
                                  {row.depth > 0 && (
                                    <span className="w-2.5 h-3 border-l border-b border-grey-border-strong rounded-bl-sm -mt-1.5 shrink-0" aria-hidden="true" />
                                  )}
                                  {row.canExpand ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleExpandNode(row.nodeKey, item.subBomId);
                                      }}
                                      aria-expanded={row.isExpanded}
                                      aria-label={`${row.isExpanded ? 'Collapse' : 'Expand'} BOM for ${item.product?.name || 'sub-product'}`}
                                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-grey-border bg-white text-grey-text-strong hover:bg-grey-bg transition-colors"
                                    >
                                      {row.isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5 text-primary" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5 text-grey-icon-strong" />
                                      )}
                                    </button>
                                  ) : (
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true">
                                      <span className="h-1.5 w-1.5 rounded-full bg-grey-border-strong" />
                                    </span>
                                  )}

                                  <div className="min-w-0 flex items-center gap-2">
                                    <div>
                                      <span className="font-medium text-grey-text-strong">{item.product?.name}</span>
                                      {item.product?.code && (
                                        <span className="text-xs text-grey-muted ml-1">({item.product.code})</span>
                                      )}
                                    </div>
                                    {item.hasSubBom && !row.isCircular && (
                                      <span
                                        title={item.subBomName ? `Sub-BOM: ${item.subBomName}` : 'Has sub-BOM'}
                                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold border ${
                                          row.isExpanded
                                            ? 'bg-primary/10 text-primary border-primary/25'
                                            : 'bg-white text-grey-muted border-grey-border'
                                        }`}
                                      >
                                        <Layers className="w-2.5 h-2.5" />
                                        Sub-BOM{item.subBomItemsCount ? ` (${item.subBomItemsCount})` : ''}
                                      </span>
                                    )}
                                    {row.isCircular && (
                                      <span className="text-[10px] font-semibold bg-warning-subtle text-warning-text px-1.5 py-0.5 rounded">
                                        Circular ref
                                      </span>
                                    )}
                                    {item.isIdentifier && (
                                      <span className="text-[10px] uppercase tracking-wider font-bold bg-primary text-white px-2 py-0.5 rounded">
                                        Identifier
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3 text-center">
                                <span className="font-bold text-grey-text-strong text-[15px]">
                                  {formatQty(row.effectiveQuantity)}
                                </span>
                                {unitLabel && (
                                  <span className="text-xs font-medium text-slate-500 ml-1.5 uppercase tracking-wide">
                                    {unitLabel}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-5 text-center text-sm text-grey-muted">
                    No components found for this BOM.
                  </div>
                )}
              </div>

              {/* Additional Note */}
              {bom.note && (
                <div className="bg-white rounded-lg border border-grey-border shadow-sm overflow-hidden">
                  <div className="px-5 py-3 border-b border-grey-border bg-gray-50">
                    <h3 className="text-sm font-semibold text-grey-text-strong">Additional Note</h3>
                  </div>
                  <div className="p-5">
                    <p className="text-sm text-grey-text whitespace-pre-wrap leading-relaxed">{bom.note}</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm text-grey-muted">Failed to load BOM details.</p>
            </div>
          )}
        </div>
        
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-grey-border px-6 py-4 bg-gray-50 rounded-b-xl sm:rounded-b-2xl">
          <div ref={exportDropdownRef} className="relative">
            <Button
              variant="primary"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              disabled={!canExport}
              icon={Download}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
            >
              <span className="inline-flex items-center gap-1.5">
                <span>
                  {isExporting === 'pdf'
                    ? 'Exporting PDF...'
                    : isExporting === 'excel'
                      ? 'Exporting Excel...'
                      : 'Export'}
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </span>
            </Button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Export options"
                className="absolute right-0 bottom-full mb-2 w-44 rounded-lg border border-grey-border bg-white py-1 shadow-lg z-20"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExport('pdf')}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-grey-text-strong hover:bg-grey-bg transition-colors"
                >
                  <FileText className="w-4 h-4 text-danger-main shrink-0" />
                  <span>Export PDF</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExport('excel')}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-grey-text-strong hover:bg-grey-bg transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-success-main shrink-0" />
                  <span>Export Excel</span>
                </button>
              </div>
            )}
          </div>
          <Button variant="secondary" onClick={onClose} text="Close" />
        </div>
      </div>
    </div>,
    root
  );
}
