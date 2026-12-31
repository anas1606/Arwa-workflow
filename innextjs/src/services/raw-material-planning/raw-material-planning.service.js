import prisma from '@/lib/prisma';

const round = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;

/**
 * Fetches BOM edges and product catalog/stocks in two flat parallel queries so shared
 * product objects (name, code, unit, image) are transferred once instead of repeated per BOM item.
 */
const fetchAllBomGraph = async ({ includeImage = true } = {}) => {
    const [allBoms, allProducts] = await Promise.all([
        prisma.bom.findMany({
            where: { is_deleted: false },
            select: {
                id: true,
                name: true,
                productId: true,
                items: {
                    select: {
                        productId: true,
                        quantity: true,
                        isIdentifier: true
                    }
                }
            }
        }),
        prisma.product.findMany({
            select: {
                id: true,
                name: true,
                code: true,
                stockQuantity: true,
                origin: true,
                is_deleted: true,
                ...(includeImage ? { image: true } : {}),
                unit: { select: { id: true, name: true, shortName: true } }
            }
        })
    ]);

    const productById = new Map();
    for (const prod of allProducts) {
        productById.set(prod.id, prod);
    }

    const bomByProductId = new Map();
    for (const bom of allBoms) {
        if (!bomByProductId.has(bom.productId)) {
            bomByProductId.set(bom.productId, bom);
        }
    }

    return { allBoms, bomByProductId, productById };
};

/**
 * Computes reserved stock across ALL active BOMs (and their sub-BOMs) in memory from every BOM's identifier.
 * Calculating globally ensures selecting only one main product still respects parts reserved by sibling products,
 * while preventing double counting when multiple main products are planned together.
 */
const buildGlobalReservedState = (allBoms, bomByProductId, productById, collectSources = false) => {
    const reservedByProductId = new Map();
    const reservedSourcesByProductId = collectSources ? new Map() : null;

    for (const bom of allBoms) {
        const identifierItem = bom.items.find((i) => i.isIdentifier && i.quantity > 0);
        if (!identifierItem) continue;

        const identifierProduct = productById.get(identifierItem.productId);
        if (!identifierProduct) continue;

        const identifierStock = identifierProduct.stockQuantity || 0;
        const bomReservedSets = Math.floor(identifierStock / identifierItem.quantity);
        if (bomReservedSets <= 0) continue;

        const mainProduct = productById.get(bom.productId);
        const identifierUnit = identifierProduct.unit
            ? (identifierProduct.unit.shortName || identifierProduct.unit.name)
            : 'No Unit';

        const walk = (items, parentMultiplier, ancestors, viaPath) => {
            for (const item of items) {
                const itemProduct = productById.get(item.productId);
                if (!itemProduct) continue;

                const nextMultiplier = parentMultiplier * item.quantity;
                const qtyReserved = bomReservedSets * nextMultiplier;
                if (qtyReserved > 0) {
                    reservedByProductId.set(
                        item.productId,
                        (reservedByProductId.get(item.productId) || 0) + qtyReserved
                    );
                    if (collectSources) {
                        if (!reservedSourcesByProductId.has(item.productId)) {
                            reservedSourcesByProductId.set(item.productId, []);
                        }
                        reservedSourcesByProductId.get(item.productId).push({
                            bomId: bom.id,
                            bomName: bom.name,
                            mainProductName: mainProduct?.name || bom.name,
                            mainProductCode: mainProduct?.code || null,
                            identifierName: identifierProduct.name,
                            identifierCode: identifierProduct.code || null,
                            identifierUnit,
                            identifierSets: round(bomReservedSets),
                            multiplier: round(nextMultiplier),
                            reservedQuantity: round(qtyReserved),
                            viaPath
                        });
                    }
                }

                if (!ancestors.has(item.productId)) {
                    const childBom = bomByProductId.get(item.productId);
                    if (childBom && childBom.items.length > 0) {
                        const nextAncestors = new Set(ancestors);
                        nextAncestors.add(item.productId);
                        walk(childBom.items, nextMultiplier, nextAncestors, [
                            ...viaPath,
                            {
                                productName: itemProduct.name,
                                productCode: itemProduct.code || null,
                                quantity: round(item.quantity)
                            }
                        ]);
                    }
                }
            }
        };

        walk(bom.items, 1, new Set([bom.productId]), []);
    }

    return { reservedByProductId, reservedSourcesByProductId };
};

const mergeBreakdown = (target, incoming = []) => {
    for (const entry of incoming) {
        const chainKey = entry.steps.map((s) => `${s.productId}:${s.quantity}`).join('>');
        const key = `${entry.productId}|${chainKey}`;
        const existing = target.find((t) => t._key === key);
        if (existing) {
            existing.coveredQuantity += entry.coveredQuantity;
        } else {
            target.push({ ...entry, _key: key });
        }
    }
};

const runPlanningExpansion = ({
    products,
    isReserved,
    bomByProductId,
    productById,
    reservedByProductId,
    includeBreakdown = false
}) => {
    const rootEntries = [];
    for (const p of products) {
        const requestedQty = parseFloat(p.quantity) || 0;
        if (requestedQty <= 0) continue;

        const bom = bomByProductId.get(p.productId);
        if (!bom || bom.items.length === 0) {
            const product = productById.get(p.productId);
            if (product && !product.is_deleted) {
                rootEntries.push({
                    product,
                    isIdentifier: false,
                    grossRequiredQuantity: requestedQty,
                    subAssemblyStock: 0,
                    subAssemblyBreakdown: []
                });
            }
            continue;
        }

        for (const item of bom.items) {
            const itemProduct = productById.get(item.productId);
            if (!itemProduct) continue;
            rootEntries.push({
                product: itemProduct,
                isIdentifier: !!item.isIdentifier,
                grossRequiredQuantity: item.quantity * requestedQty,
                subAssemblyStock: 0,
                subAssemblyBreakdown: []
            });
        }
    }

    const state = new Map();
    const addDemand = (e) => {
        const existing = state.get(e.product.id);
        if (existing) {
            existing.grossRequiredQuantity += e.grossRequiredQuantity;
            existing.subAssemblyStock += e.subAssemblyStock;
            existing.isIdentifier = existing.isIdentifier || e.isIdentifier;
            if (includeBreakdown) {
                mergeBreakdown(existing.subAssemblyBreakdown, e.subAssemblyBreakdown);
            }
        } else {
            const breakdown = [];
            if (includeBreakdown) {
                mergeBreakdown(breakdown, e.subAssemblyBreakdown);
            }
            state.set(e.product.id, {
                product: e.product,
                isIdentifier: e.isIdentifier,
                grossRequiredQuantity: e.grossRequiredQuantity,
                subAssemblyStock: e.subAssemblyStock,
                subAssemblyBreakdown: breakdown
            });
        }
    };
    rootEntries.forEach(addDemand);

    // Discover reachable sub-assembly DAG in memory so parents expand before children
    const childrenOf = new Map();
    const inDegree = new Map();
    const stack = rootEntries.map((e) => e.product.id);
    stack.forEach((id) => { if (!inDegree.has(id)) inDegree.set(id, 0); });
    const discovered = new Set();
    while (stack.length > 0) {
        const id = stack.pop();
        if (discovered.has(id)) continue;
        discovered.add(id);
        const bom = bomByProductId.get(id);
        const items = bom ? bom.items : [];
        childrenOf.set(id, items);
        for (const item of items) {
            inDegree.set(item.productId, (inDegree.get(item.productId) || 0) + 1);
            stack.push(item.productId);
        }
    }

    const queue = [...inDegree.entries()].filter(([, d]) => d === 0).map(([id]) => id);
    while (queue.length > 0) {
        const id = queue.shift();
        const node = state.get(id);
        const items = childrenOf.get(id) || [];

        if (node) {
            const actualStock = node.product.stockQuantity || 0;
            const reserved = isReserved ? (reservedByProductId.get(id) || 0) : 0;
            const shortage = Math.max(0, node.grossRequiredQuantity + reserved - node.subAssemblyStock - actualStock);

            if (shortage > 0 && items.length > 0) {
                node.expanded = true;
                const coveredUnits = node.subAssemblyStock + actualStock;
                const nodeUnit = node.product.unit ? (node.product.unit.shortName || node.product.unit.name) : 'No Unit';
                const parentSources = node.subAssemblyBreakdown || [];

                for (const item of items) {
                    const itemProduct = productById.get(item.productId);
                    if (!itemProduct) continue;

                    let childBreakdown = [];
                    if (includeBreakdown) {
                        const step = {
                            productId: itemProduct.id,
                            productName: itemProduct.name,
                            productCode: itemProduct.code || null,
                            quantity: item.quantity
                        };
                        childBreakdown = parentSources.map((src) => ({
                            ...src,
                            multiplier: src.multiplier * item.quantity,
                            coveredQuantity: src.coveredQuantity * item.quantity,
                            steps: [...src.steps, step]
                        }));
                        if (actualStock > 0) {
                            childBreakdown.push({
                                productId: node.product.id,
                                productName: node.product.name,
                                productCode: node.product.code || null,
                                unit: nodeUnit,
                                stockQuantity: actualStock,
                                multiplier: item.quantity,
                                coveredQuantity: actualStock * item.quantity,
                                steps: [step]
                            });
                        }
                    }

                    addDemand({
                        product: itemProduct,
                        isIdentifier: !!item.isIdentifier,
                        grossRequiredQuantity: node.grossRequiredQuantity * item.quantity,
                        subAssemblyStock: coveredUnits * item.quantity,
                        subAssemblyBreakdown: childBreakdown
                    });
                }
            }
        }

        for (const item of items) {
            const d = inDegree.get(item.productId) - 1;
            inDegree.set(item.productId, d);
            if (d === 0) queue.push(item.productId);
        }
    }

    return { rootEntries, state, childrenOf };
};

export const calculateRawMaterialPlanning = async ({ products, isReserved, origin }) => {
    try {
        if (!products || !Array.isArray(products) || products.length === 0) {
            return { success: false, message: 'No products provided' };
        }

        const { allBoms, bomByProductId, productById } = await fetchAllBomGraph({ includeImage: true });
        const { reservedByProductId } = isReserved
            ? buildGlobalReservedState(allBoms, bomByProductId, productById, false)
            : { reservedByProductId: new Map() };

        const { rootEntries, state, childrenOf } = runPlanningExpansion({
            products,
            isReserved,
            bomByProductId,
            productById,
            reservedByProductId,
            includeBreakdown: false
        });

        let result = [...state.values()].filter((m) => !m.expanded).map((m) => {
            const actualStock = m.product.stockQuantity || 0;
            const reserved = isReserved ? (reservedByProductId.get(m.product.id) || 0) : 0;
            const shortage = Math.max(0, m.grossRequiredQuantity + reserved - m.subAssemblyStock - actualStock);
            return {
                productId: m.product.id,
                productName: m.product.name,
                productCode: m.product.code,
                unit: m.product.unit ? (m.product.unit.shortName || m.product.unit.name) : 'No Unit',
                image: m.product.image || null,
                origin: m.product.origin,
                isIdentifier: m.isIdentifier,
                actualStock: round(actualStock),
                subAssemblyStock: round(m.subAssemblyStock),
                requiredQuantity: round(m.grossRequiredQuantity),
                reservedQuantity: round(reserved),
                availableQuantity: round(actualStock),
                needsToOrder: round(shortage)
            };
        });

        if (origin && origin !== 'ALL') {
            result = result.filter((r) => r.origin === origin);
        }

        const orderIndex = new Map();
        let currentIdx = 0;
        const q = rootEntries.map((e) => e.product.id);

        while (q.length > 0) {
            const id = q.shift();
            if (orderIndex.has(id)) continue;

            orderIndex.set(id, currentIdx++);
            const items = childrenOf.get(id) || [];
            for (const item of items) {
                q.push(item.productId);
            }
        }

        result.sort((a, b) => (orderIndex.get(a.productId) ?? Infinity) - (orderIndex.get(b.productId) ?? Infinity));

        return { success: true, data: result };
    } catch (err) {
        console.error('Error in calculateRawMaterialPlanning:', err);
        return { success: false, message: 'Internal server error while calculating raw material planning' };
    }
};

export const getRawMaterialStockBreakdown = async ({ products, isReserved, targetProductId }) => {
    try {
        if (!products || !Array.isArray(products) || products.length === 0 || !targetProductId) {
            return { success: false, message: 'products and targetProductId are required' };
        }

        const { allBoms, bomByProductId, productById } = await fetchAllBomGraph({ includeImage: false });
        const { reservedByProductId, reservedSourcesByProductId } = isReserved
            ? buildGlobalReservedState(allBoms, bomByProductId, productById, true)
            : { reservedByProductId: new Map(), reservedSourcesByProductId: new Map() };

        const { state } = runPlanningExpansion({
            products,
            isReserved,
            bomByProductId,
            productById,
            reservedByProductId,
            includeBreakdown: true
        });

        const targetNode = state.get(targetProductId);
        const subAssemblyBreakdown = (targetNode?.subAssemblyBreakdown || []).map((src) => ({
            productId: src.productId,
            productName: src.productName,
            productCode: src.productCode,
            unit: src.unit,
            stockQuantity: round(src.stockQuantity),
            multiplier: round(src.multiplier),
            coveredQuantity: round(src.coveredQuantity),
            steps: src.steps.map((s) => ({
                productId: s.productId,
                productName: s.productName,
                productCode: s.productCode,
                quantity: round(s.quantity)
            }))
        }));

        const reservedBreakdown = isReserved
            ? (reservedSourcesByProductId?.get(targetProductId) || [])
            : [];

        return { success: true, data: { subAssemblyBreakdown, reservedBreakdown } };
    } catch (err) {
        console.error('Error in getRawMaterialStockBreakdown:', err);
        return { success: false, message: 'Internal server error while fetching stock breakdown' };
    }
};
