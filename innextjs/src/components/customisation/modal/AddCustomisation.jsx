import React, { useState, useEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import Button from '@/common/buttons/Button';
import Input from '@/common/input/Input';
import { toast } from 'sonner';
import { createBodyDesignApi, createColourApi } from '@/lib/fetcher';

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

export default function AddCustomisation({ open, optionType = 'body_design', onClose, onAdd }) {
  const isBodyDesign = optionType === 'body_design';
  const labelTitle = isBodyDesign ? 'Body Design' : 'Colour';

  const [name, setName] = useState('');
  const [type, setType] = useState('STANDARD');
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleId = useId();

  const handleClose = useCallback(() => {
    setName('');
    setType('STANDARD');
    setError(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;

    document.body.style.overflow = 'hidden';
    document.body.style.paddingRight = `${scrollbarWidth}px`;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose]);

  const submit = async (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(`${labelTitle} name is required.`);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const payload = { name: trimmedName, type };
      const res = isBodyDesign
        ? await createBodyDesignApi(payload)
        : await createColourApi(payload);

      if (res.data && res.data.success) {
        toast.success(`${labelTitle} created successfully`);
        onAdd(res.data.data);
        handleClose();
      } else {
        const errorMsg = res.error?.message || res.data?.message || `Failed to create ${labelTitle.toLowerCase()}`;
        setError(errorMsg);
        toast.error(errorMsg);
      }
    } catch (err) {
      const errorMsg = err?.response?.data?.message || err.message || 'An unexpected error occurred.';
      setError(errorMsg);
      toast.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!open) return null;
  const root = getModalRoot();
  if (!root) return null;

  return createPortal(
    <div className="app-modal-layer" role="presentation">
      <button
        type="button"
        className="app-modal-backdrop animate-modal-backdrop"
        aria-label="Close dialog"
        onClick={handleClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="app-modal-panel bg-white shadow-2xl rounded-xl sm:rounded-2xl border border-grey-border animate-modal-panel max-w-md w-full"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-grey-border px-4 py-3">
          <h2 id={titleId} className="text-base font-bold text-grey-text-strong">
            Add {labelTitle}
          </h2>
          <button
            type="button"
            className="btn-ghost h-9 w-9 min-h-0 rounded-md p-0 flex items-center justify-center transition-colors hover:bg-grey-bg text-grey-muted hover:text-grey-text-strong"
            onClick={handleClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <form id="customisation-option-add-form" className="flex flex-col gap-4" onSubmit={submit}>
            <Input
              type="text"
              id="customisation-option-name"
              label={<span>{labelTitle} name <span className="text-danger-main">*</span></span>}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isBodyDesign ? 'e.g. Elegant Curves' : 'e.g. Matte Black'}
              autoFocus
            />
            <Input
              type="select"
              id="customisation-option-type"
              label="Type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              options={[
                { label: 'Standard', value: 'STANDARD' },
                { label: 'Non-Standard', value: 'NON_STANDARD' },
              ]}
              hidePlaceholder
            />
            {error ? (
              <p className="text-sm font-medium text-danger-dark" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        </div>
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-grey-border px-4 py-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" className="flex-1" onClick={handleClose} text="Cancel" />
          <Button
            variant="primary"
            type="submit"
            form="customisation-option-add-form"
            className="flex-1"
            text={isSubmitting ? 'Adding...' : `Add ${labelTitle}`}
            disabled={isSubmitting}
          />
        </div>
      </div>
    </div>,
    root
  );
}
