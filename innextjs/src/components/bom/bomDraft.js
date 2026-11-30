import { getProductsApi } from '@/lib/fetcher';

const BOM_DRAFT_PREFIX = 'arwa:bom-draft:';

export const createDefaultBomItems = () => [
  { product: null, quantity: '1', isIdentifier: true },
  { product: null, quantity: '1', isIdentifier: false },
];

export const formatProductOption = (product) => {
  if (!product) return null;
  const codePart = product.code ? ` (${product.code})` : '';
  const unitName = product.unit?.shortName || product.unit?.name;
  const unitPart = unitName ? ` - ${unitName}` : '';
  return {
    label: `${product.name}${codePart}${unitPart}`,
    value: product.id,
  };
};

export const fetchBomProductOptions = async (limit = 10, search = '') => {
  const res = await getProductsApi(1, limit, search, 'ACTIVE', 'ALL', 'ALL', 'ALL', true);
  if (!res.data?.success) return null;
  return (res.data.data?.data || []).map(formatProductOption);
};

export const getBomDraftKey = (mode, bomId = null) => {
  if (mode === 'create') return `${BOM_DRAFT_PREFIX}create`;
  if (mode === 'edit' && bomId) return `${BOM_DRAFT_PREFIX}edit:${bomId}`;
  return null;
};

const normalizeProductOption = (opt) => {
  if (!opt || typeof opt !== 'object' || !opt.value) return null;
  return {
    value: String(opt.value),
    label: String(opt.label || ''),
  };
};

export const saveBomDraft = (key, draft) => {
  if (typeof window === 'undefined' || !key || !draft) return;
  try {
    const payload = {
      name: typeof draft.name === 'string' ? draft.name : '',
      mainProduct: normalizeProductOption(draft.mainProduct),
      note: typeof draft.note === 'string' ? draft.note : '',
      items: Array.isArray(draft.items)
        ? draft.items.map((item) => ({
            product: normalizeProductOption(item?.product),
            quantity:
              item?.quantity !== undefined && item?.quantity !== null
                ? String(item.quantity)
                : '1',
            isIdentifier: Boolean(item?.isIdentifier),
          }))
        : [],
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(key, JSON.stringify(payload));
  } catch (error) {
    console.error('Failed to save BOM draft:', error);
  }
};

export const readBomDraft = (key) => {
  if (typeof window === 'undefined' || !key) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      mainProduct: normalizeProductOption(parsed.mainProduct),
      note: typeof parsed.note === 'string' ? parsed.note : '',
      items: Array.isArray(parsed.items)
        ? parsed.items.map((item) => ({
            product: normalizeProductOption(item?.product),
            quantity:
              item?.quantity !== undefined && item?.quantity !== null
                ? String(item.quantity)
                : '1',
            isIdentifier: Boolean(item?.isIdentifier),
          }))
        : [],
    };
  } catch (error) {
    console.error('Failed to read BOM draft:', error);
    return null;
  }
};

export const clearBomDraft = (key) => {
  if (typeof window === 'undefined' || !key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch (error) {
    console.error('Failed to clear BOM draft:', error);
  }
};

export const getSafeBomReturnPath = (rawReturnTo) => {
  const candidate = Array.isArray(rawReturnTo) ? rawReturnTo[0] : rawReturnTo;
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return null;
    if (parsed.pathname !== '/bom/create' && !parsed.pathname.startsWith('/bom/edit/')) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
};

export const buildProductCreateHref = (returnTo) => ({
  pathname: '/inventory/product/create',
  query: { returnTo },
});

