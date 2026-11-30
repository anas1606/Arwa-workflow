import React, { useState, useEffect, useId, useCallback } from 'react';
import { useRouter } from 'next/router';
import { Layers, Plus } from 'lucide-react';
import Button from '@/common/buttons/Button';
import Input from '@/common/input/Input';
import AsyncSelectInput from '@/common/input/AsyncSelectInput';
import { usePermission } from '@/hooks/usePermission';
import { toast } from 'sonner';
import { getBomByIdApi, updateBomApi } from '@/lib/fetcher';
import {
  buildProductCreateHref,
  clearBomDraft,
  createDefaultBomItems,
  fetchBomProductOptions,
  formatProductOption,
  getBomDraftKey,
  readBomDraft,
  saveBomDraft,
} from './bomDraft';

export default function EditBom() {
  const router = useRouter();
  const { id } = router.query;
  const bomId = Array.isArray(id) ? id[0] : id;
  const { canCreate: canCreateProduct } = usePermission('products');
  const draftKey = getBomDraftKey('edit', bomId);

  const [name, setName] = useState('');
  const [mainProduct, setMainProduct] = useState(null);
  const [note, setNote] = useState('');

  const [items, setItems] = useState([]);
  const [defaultProducts, setDefaultProducts] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);


  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const titleId = useId();

  const fetchBomDetails = useCallback(async (targetId, isActive = () => true) => {
    setIsLoading(true);
    try {
      const response = await getBomByIdApi(targetId);
      if (!isActive()) return;
      if (response.data?.success) {
        const bomData = response.data.data;
        setName(bomData.name);
        setNote(bomData.note || '');
        if (bomData.product) {
          setMainProduct(formatProductOption(bomData.product));
        } else {
          setMainProduct(null);
        }

        if (bomData.items && bomData.items.length > 0) {
          setItems(bomData.items.map(item => ({
            product: formatProductOption(item.product),
            quantity: item.quantity.toString(),
            isIdentifier: item.isIdentifier || false
          })));
        } else {
          setItems(createDefaultBomItems());
        }
      } else {
        toast.error('Failed to fetch BOM details');
        router.push('/bom');
      }
    } catch (err) {
      console.error(err);
      if (!isActive()) return;
      toast.error('An error occurred while fetching BOM details');
      router.push('/bom');
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!router.isReady || !bomId) return;
    let active = true;
    const isActive = () => active;

    Promise.resolve().then(() => {
      if (!active) return;
      const savedDraft = readBomDraft(getBomDraftKey('edit', bomId));
      if (savedDraft) {
        setName(savedDraft.name);
        setMainProduct(savedDraft.mainProduct);
        setNote(savedDraft.note);
        setItems(savedDraft.items.length > 0 ? savedDraft.items : createDefaultBomItems());
        setIsLoading(false);
      } else {
        fetchBomDetails(bomId, isActive);
      }
    });

    return () => {
      active = false;
    };
  }, [router.isReady, bomId, fetchBomDetails]);

  const handleClose = () => {
    clearBomDraft(draftKey);
    router.push('/bom');
  };

  const handleCreateProduct = () => {
    if (!bomId) return;
    saveBomDraft(draftKey, { name, mainProduct, note, items });
    router.push(buildProductCreateHref(`/bom/edit/${bomId}`));
  };

  useEffect(() => {
    let active = true;
    fetchBomProductOptions(10, '')
      .then((options) => {
        if (active && options) {
          setDefaultProducts(options);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadMainProducts = async (input) => {
    if (!input && defaultProducts.length > 0) return defaultProducts;
    const options = await fetchBomProductOptions(input ? 20 : 10, input);
    if (!options) return [];
    if (!input) setDefaultProducts(options);
    return options;
  };

  const loadComponentProducts = async (input, currentItemId) => {
    const selectedIds = new Set(
      items.filter(i => i.product && i.product.value !== currentItemId).map(i => i.product.value)
    );

    if (!input && defaultProducts.length > 0) {
      return defaultProducts.filter(p => !selectedIds.has(p.value));
    }

    const options = await fetchBomProductOptions(input ? 20 : 10, input);
    if (!options) return [];
    return options.filter(p => !selectedIds.has(p.value));
  };

  const submit = async (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error('BOM name is required.');
      return;
    }
    if (!mainProduct) {
      toast.error('Main product is required.');
      return;
    }

    const validItems = items.filter(i => i.product && parseFloat(i.quantity) > 0);
    if (validItems.length === 0) {
      toast.error('At least one valid component product and quantity > 0 is required.');
      return;
    }
    


    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        productId: mainProduct.value,
        note: note.trim() || null,
        items: validItems.map(i => ({
          productId: i.product.value,
          quantity: parseFloat(i.quantity),
          isIdentifier: i.isIdentifier || false
        }))
      };

      const response = await updateBomApi(bomId, payload);
      if (response.data && response.data.success) {
        clearBomDraft(draftKey);
        toast.success('BOM updated successfully!');
        router.push('/bom');
      } else {
        const errorMsg = response.error?.message || response.data?.message || 'Failed to update BOM';
        toast.error(errorMsg);
      }
    } catch (err) {
      toast.error('An error occurred while updating the BOM');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col h-full animate-in fade-in">
        <div className="flex shrink-0 items-center justify-between bg-white px-6 py-4 border-b border-grey-border z-10">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 shrink-0 bg-gray-200 animate-pulse rounded-md"></div>
            <div>
              <div className="h-6 w-32 bg-gray-200 animate-pulse rounded mb-2"></div>
              <div className="h-3 w-48 bg-gray-200 animate-pulse rounded"></div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-20 bg-gray-200 animate-pulse rounded-md"></div>
            <div className="h-10 w-24 bg-gray-200 animate-pulse rounded-md"></div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4">
          <div className="mx-auto flex flex-col gap-4">
            
            {/* General Info Skeleton */}
            <div className="bg-white rounded-md border border-grey-border shadow-sm overflow-hidden animate-pulse">
              <div className="px-6 py-4 border-b border-grey-border flex items-center gap-2">
                <div className="h-4 w-40 bg-gray-200 rounded"></div>
              </div>
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="h-3 w-20 bg-gray-200 rounded mb-2"></div>
                  <div className="h-10 w-full bg-gray-200 rounded-md"></div>
                </div>
                <div>
                  <div className="h-3 w-24 bg-gray-200 rounded mb-2"></div>
                  <div className="h-10 w-full bg-gray-200 rounded-md"></div>
                </div>
              </div>
            </div>

            {/* Components Skeleton */}
            <div className="bg-white rounded-md border border-grey-border shadow-sm overflow-hidden animate-pulse">
              <div className="px-6 py-4 border-b border-grey-border flex items-center justify-between">
                <div className="h-4 w-32 bg-gray-200 rounded"></div>
              </div>
              <div className="p-4">
                <div className="hidden lg:grid grid-cols-2 gap-8 px-1 mb-3">
                  <div className="flex items-center gap-4 pr-[5.5rem]">
                    <div className="flex-1 h-3 bg-gray-200 rounded"></div>
                    <div className="w-32 h-3 bg-gray-200 rounded"></div>
                  </div>
                  <div className="flex items-center gap-4 pr-[5.5rem]">
                    <div className="flex-1 h-3 bg-gray-200 rounded"></div>
                    <div className="w-32 h-3 bg-gray-200 rounded"></div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-start gap-4">
                      <div className="flex-1 h-10 bg-gray-200 rounded-md"></div>
                      <div className="w-32 shrink-0 h-10 bg-gray-200 rounded-md"></div>
                      <div className="w-10 h-10 shrink-0 bg-gray-200 rounded-md"></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Note Skeleton */}
            <div className="bg-white rounded-md border border-grey-border shadow-sm overflow-hidden animate-pulse">
              <div className="px-6 py-4 border-b border-grey-border flex items-center gap-2">
                <div className="h-4 w-32 bg-gray-200 rounded"></div>
              </div>
              <div className="p-6">
                <div className="h-24 w-full bg-gray-200 rounded-md"></div>
              </div>
            </div>

          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full animate-in fade-in" aria-labelledby={titleId}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row shrink-0 items-start sm:items-center justify-between bg-white px-4 sm:px-6 py-4 border-b border-grey-border z-10 gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-grey-border">
            <Layers className="h-5 w-5 text-primary" strokeWidth={2.5} />
          </div>
          <div>
            <h2 id={titleId} className="text-xl font-bold text-grey-text-strong">
              Edit BOM
            </h2>
            <p className="text-xs text-grey-muted mt-0.5">Modify materials for a product</p>
          </div>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Button variant="secondary" onClick={handleClose} text="Cancel" className="flex-1 sm:flex-none" />
          <Button variant="primary" type="submit" form="bom-edit-form" text={isSubmitting ? "Saving..." : "Save BOM"} disabled={isSubmitting} className="flex-1 sm:flex-none" />
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto py-4">
        <div className="mx-auto flex flex-col gap-4">
          <form id="bom-edit-form" className="flex flex-col gap-4" onSubmit={submit}>
            {/* General Info */}
            <div className="bg-white rounded-md border border-grey-border shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-grey-border flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-grey-text-strong">General Information</h3>
              </div>
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <Input
                  type="text"
                  id="bom-name"
                  label="BOM Name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Standard Assembly"
                  autoFocus
                />
                <AsyncSelectInput
                  id="main-product"
                  label="Main Product"
                  required
                  value={mainProduct}
                  onChange={(opt) => setMainProduct(opt || null)}
                  placeholder="Select product"
                  defaultOptions={defaultProducts}
                  isLoading={isLoadingProducts}
                  loadOptions={loadMainProducts}
                />
              </div>
            </div>

            {/* Components */}
            <div className="bg-white rounded-xl border border-grey-surface shadow-sm overflow-hidden flex flex-col">
              <div className="px-6 py-4 bg-white flex flex-wrap items-center justify-between gap-3 border-b border-grey-surface/60">
                <div>
                  <h3 className="text-base font-bold text-grey-text-strong">Bill of Materials</h3>
                  <p className="text-xs text-grey-muted mt-0.5">Define the materials and quantities required</p>
                </div>
                {canCreateProduct && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Plus}
                    text="Create Product"
                    onClick={handleCreateProduct}
                    disabled={isSubmitting}
                    className="shrink-0"
                  />
                )}
              </div>
              
              <div className="p-6 bg-white">
                <div className="flex flex-col gap-4">
                  {items.map((item, index) => (
                    <div 
                      key={index} 
                      className="flex flex-col sm:flex-row items-center gap-3 w-full"
                    >
                      {/* Material */}
                      <div className="flex-1 w-full">
                        <AsyncSelectInput
                          value={item.product}
                          onChange={(opt) => {
                            setItems((prev) =>
                              prev.map((itm, idx) =>
                                idx === index ? { ...itm, product: opt || null } : itm
                              )
                            );
                          }}
                          placeholder="Select material..."
                          defaultOptions={defaultProducts.filter(p => !items.filter(i => i.product && i.product.value !== item.product?.value).map(i => i.product.value).includes(p.value))}
                          isLoading={isLoadingProducts}
                          loadOptions={(input) => loadComponentProducts(input, item.product?.value)}
                          hidePlaceholder={true}
                        />
                      </div>

                      {/* Quantity */}
                      <div className="w-full sm:w-[150px] shrink-0">
                        <Input 
                          type="number" 
                          placeholder="Qty" 
                          value={item.quantity} 
                          onChange={(e) => {
                            let val = e.target.value;
                            if (val !== '' && parseFloat(val) <= 0) val = '1';
                            setItems((prev) =>
                              prev.map((itm, idx) =>
                                idx === index ? { ...itm, quantity: val } : itm
                              )
                            );
                          }} 
                          hidePlaceholder 
                          min="1" 
                          step="any" 
                        />
                      </div>

                      {/* Identifier */}
                      <div className="flex items-center justify-center w-full sm:w-auto shrink-0 bg-white px-4 h-11 rounded-md border border-grey-border">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input 
                            type="checkbox" 
                            checked={item.isIdentifier || false}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setItems((prev) =>
                                prev.map((itm, idx) => {
                                  if (idx === index) {
                                    return { ...itm, isIdentifier: checked };
                                  }
                                  return checked ? { ...itm, isIdentifier: false } : itm;
                                })
                              );
                            }}
                            className="h-4 w-4 rounded border-grey-border text-primary focus:ring-primary/20"
                          />
                          <span className="text-sm font-medium text-grey-text-strong whitespace-nowrap">Identifier</span>
                        </label>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto mt-2 sm:mt-0">
                        <button
                          type="button"
                          onClick={() => {
                            setItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
                          }}
                          className={`flex items-center justify-center w-11 h-11 rounded-md transition-all ${items.length > 1 ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C] shadow-sm' : 'bg-grey-border/50 text-grey-icon cursor-not-allowed'}`}
                          disabled={items.length <= 1}
                        >
                          <svg width="14" height="2" viewBox="0 0 14 2" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M1 1H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                          </svg>
                        </button>
                        
                        {index === items.length - 1 ? (
                          <button
                            type="button"
                            onClick={() => setItems((prev) => [...prev, { product: null, quantity: '1', isIdentifier: prev.length === 0 }])}
                            className="flex items-center justify-center w-11 h-11 rounded-md bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-all shadow-sm"
                          >
                            <Plus className="w-5 h-5" />
                          </button>
                        ) : (
                          <div className="w-11 h-11 hidden sm:block"></div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Note */}
            <div className="bg-white rounded-md border border-grey-border shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-grey-border flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-grey-text-strong">Additional Note</h3>
              </div>
              <div className="p-6">
                <textarea
                  className="w-full h-24 p-3 border border-grey-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary resize-y"
                  placeholder="Any additional notes or instructions for this BOM..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                ></textarea>
              </div>
            </div>


          </form>
        </div>
      </div>
    </div>
  );
}
