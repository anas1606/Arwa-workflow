import { toast } from 'sonner';
import { getLastOrderLineSpecsApi } from '@/lib/fetcher';

export const createBlankSpecs = () => ({
  bodyDesignId: '',
  bodyDesignIdName: '',
  colourId: '',
  colourIdName: '',
  brandId: '',
  brandIdName: '',
  stickerId: '',
  stickerIdName: '',
  accessoriesType: 'STANDARD',
  accessoriesNote: '',
  packingType: 'STANDARD',
  packingNote: '',
  packagingId: '',
  packagingIdName: '',
});

const hasPopulatedSpecs = (specs) => Boolean(
  specs?.bodyDesignId ||
  specs?.colourId ||
  specs?.brandId ||
  specs?.stickerId ||
  specs?.packagingId ||
  specs?.accessoriesType === 'CUSTOMIZE' ||
  specs?.packingType === 'CUSTOMIZE'
);

export const fetchAndApplyLastSpecs = async ({
  customerId,
  model,
  excludeOrderId = null,
  setLines,
  showToast = true,
}) => {
  if (!customerId || !model?.id) return;
  try {
    const res = await getLastOrderLineSpecsApi(customerId, model.id, excludeOrderId);
    const fetched = res.data?.data;
    if (!fetched?.specs) return;

    setLines((prev) => prev.map((line) => {
      if (line.model.id !== model.id || hasPopulatedSpecs(line.specs)) return line;
      return {
        ...line,
        specs: {
          ...line.specs,
          ...fetched.specs,
        },
      };
    }));

    if (showToast) {
      toast.info(`Loaded last specs for ${model.name}${fetched.orderNumber ? ` (from ${fetched.orderNumber})` : ''}`);
    }
  } catch (err) {
    console.error('Failed to fetch last order line specs:', err);
  }
};

export const switchCustomerAndRefreshSpecs = async ({
  prevCustomerId,
  newCustomer,
  lines,
  setCustomer,
  setLines,
  excludeOrderId = null,
}) => {
  setCustomer(newCustomer);
  if (!newCustomer || newCustomer.id === prevCustomerId || lines.length === 0) return;

  const resetLines = lines.map((line) => ({ ...line, specs: createBlankSpecs() }));
  setLines(resetLines);

  await Promise.all(
    resetLines.map((line) =>
      fetchAndApplyLastSpecs({
        customerId: newCustomer.id,
        model: line.model,
        excludeOrderId,
        setLines,
        showToast: false,
      })
    )
  );
};
