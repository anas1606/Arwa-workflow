import prisma from '@/lib/prisma';
import { deleteFile } from '@/lib/upload';

export const createProduct = async (data, userId = null) => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // Ensure name is unique or code is unique? Typically code is unique.
            if (data.code) {
                const existingCode = await tx.product.findFirst({
                    where: {
                        code: { equals: data.code, mode: 'insensitive' },
                        is_deleted: false
                    }
                });
                if (existingCode) {
                    throw new Error('A product with this code already exists');
                }
            }

            const existingName = await tx.product.findFirst({
                where: {
                    name: { equals: data.name, mode: 'insensitive' },
                    is_deleted: false
                }
            });
            
            if (existingName) {
                throw new Error('A product with this name already exists');
            }

            // Validate Category
            if (!data.categoryId) {
                throw new Error('Category is required');
            }
            const category = await tx.category.findUnique({
                where: { id: data.categoryId }
            });
            if (!category || category.is_deleted) {
                throw new Error('The specified category does not exist or has been deleted');
            }

            if (data.unitId) {
                const unit = await tx.unit.findUnique({
                    where: { id: data.unitId }
                });
                if (!unit || unit.is_deleted) {
                    throw new Error('The specified unit does not exist or has been deleted');
                }
            }

            return await tx.product.create({
                data: {
                    name: data.name,
                    code: data.code || null,
                    stockQuantity: data.stockQuantity !== undefined ? data.stockQuantity : undefined,
                    lowStockThreshold: data.lowStockThreshold !== undefined ? data.lowStockThreshold : undefined,
                    categoryId: data.categoryId,
                    unitId: data.unitId || null,
                    isActive: data.isActive !== undefined ? data.isActive : undefined,
                    isSellable: data.isSellable !== undefined ? data.isSellable : undefined,
                    image: data.image || null,
                    origin: data.origin || 'INDIA',
                    createdBy: userId || data.createdBy || null,
                },
            });
        });

        return { success: true, data: result };
    } catch (error) {
        console.error('Error in createProduct service:', error);
        return { success: false, message: error.message || 'An internal server error occurred while creating product.', error: error.message };
    }
};

export const getAllProducts = async (page = 1, limit = 10, search = '', statusFilter = 'ALL', categoryId = 'ALL', stockFilter = 'ALL', unitId = 'ALL', minimal = false, isSellable = 'ALL') => {
    try {
        const skip = (page - 1) * limit;
        const take = parseInt(limit);
        const where = { is_deleted: false };

        if (search) {
            where.OR = [
                { name: { contains: search, mode: 'insensitive' } },
                { code: { contains: search, mode: 'insensitive' } }
            ];
        }

        if (statusFilter === 'ACTIVE') {
            where.isActive = true;
        } else if (statusFilter === 'INACTIVE') {
            where.isActive = false;
        }

        if (isSellable === 'true' || isSellable === true) {
            where.isSellable = true;
        } else if (isSellable === 'false' || isSellable === false) {
            where.isSellable = false;
        }

        if (categoryId && categoryId !== 'ALL') {
            const allCats = await prisma.category.findMany({
                where: { is_deleted: false },
                select: { id: true, parentId: true }
            });

            const getDescendants = (parentId, categories) => {
                let descendants = new Set();
                const children = categories.filter(c => c.parentId === parentId);
                children.forEach(c => {
                    descendants.add(c.id);
                    getDescendants(c.id, categories).forEach(d => descendants.add(d));
                });
                return descendants;
            };

            const descendantIds = Array.from(getDescendants(categoryId, allCats));
            
            where.categoryId = {
                in: [categoryId, ...descendantIds]
            };
        }

        if (unitId && unitId !== 'ALL') {
            where.unitId = unitId;
        }

        if (stockFilter === 'LOW') {
            where.stockQuantity = { lte: prisma.product.fields.lowStockThreshold };
        }

        const selectFields = minimal ? {
            id: true,
            name: true,
            code: true,
            stockQuantity: true,
            isSellable: true,
            unitId: true,
            unit: { select: { id: true, name: true, shortName: true } },
            category: { select: { id: true, name: true } }
        } : {
            id: true,
            name: true,
            code: true,
            stockQuantity: true,
            lowStockThreshold: true,
            isActive: true,
            isSellable: true,
            image: true,
            origin: true,
            categoryId: true,
            unitId: true,
            createdAt: true,
            updatedAt: true,
            createdBy: true,
            updatedBy: true,
            category: {
                select: {
                    id: true,
                    name: true
                }
            },
            unit: {
                select: {
                    id: true,
                    name: true,
                    shortName: true
                }
            }
        };

        const [data, total] = await Promise.all([
            prisma.product.findMany({
                where,
                skip,
                take,
                select: selectFields,
                orderBy: {
                    createdAt: 'desc'
                }
            }),
            prisma.product.count({ where })
        ]);

        let enrichedData = data;
        
        if (!minimal) {
            // Fetch user names
            const userIds = new Set();
            data.forEach(p => {
                if (p.createdBy) userIds.add(p.createdBy);
                if (p.updatedBy) userIds.add(p.updatedBy);
            });

            const users = await prisma.user.findMany({
                where: { id: { in: Array.from(userIds) } },
                select: { id: true, username: true }
            });
            
            const userMap = {};
            users.forEach(u => userMap[u.id] = u.username);

            enrichedData = data.map(p => ({
                ...p,
                createdByName: userMap[p.createdBy] || null,
                updatedByName: userMap[p.updatedBy] || null
            }));
        }

        const totalPages = Math.ceil(total / take);

        return { 
            success: true, 
            data: {
                data: enrichedData,
                pagination: {
                    totalItems: total,
                    pageSize: take,
                    pageNo: parseInt(page),
                    totalPages
                }
            } 
        };
    } catch (error) {
        console.error('Error in getAllProducts service:', error);
        return { success: false, message: 'An internal server error occurred while fetching products.' };
    }
};

export const getProductById = async (id) => {
    try {
        const product = await prisma.product.findUnique({
            where: { id, is_deleted: false },
            include: {
                category: {
                    select: { id: true, name: true }
                },
                unit: {
                    select: { id: true, name: true, shortName: true }
                }
            }
        });

        if (!product) {
            return { success: false, message: 'Product not found' };
        }

        return { success: true, data: product };
    } catch (error) {
        console.error('Error in getProductById service:', error);
        return { success: false, message: 'An internal server error occurred while fetching the product.' };
    }
};

export const updateProduct = async (id, data, userId = null) => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            const existing = await tx.product.findUnique({
                where: { id, is_deleted: false }
            });

            if (!existing) {
                throw new Error('Product not found');
            }

            if (data.code && data.code !== existing.code) {
                const existingCode = await tx.product.findFirst({
                    where: {
                        code: { equals: data.code, mode: 'insensitive' },
                        is_deleted: false,
                        id: { not: id }
                    }
                });
                if (existingCode) {
                    throw new Error('A product with this code already exists');
                }
            }

            if (data.name && data.name !== existing.name) {
                const existingName = await tx.product.findFirst({
                    where: {
                        name: { equals: data.name, mode: 'insensitive' },
                        is_deleted: false,
                        id: { not: id }
                    }
                });
                if (existingName) {
                    throw new Error('A product with this name already exists');
                }
            }

            const updateData = {};
            if (data.name !== undefined) updateData.name = data.name;
            if (data.code !== undefined) updateData.code = data.code;
            if (data.stockQuantity !== undefined) updateData.stockQuantity = data.stockQuantity;
            if (data.lowStockThreshold !== undefined) updateData.lowStockThreshold = data.lowStockThreshold;
            if (data.categoryId !== undefined) updateData.categoryId = data.categoryId;
            if (data.unitId !== undefined) updateData.unitId = data.unitId;
            if (data.isActive !== undefined) updateData.isActive = data.isActive;
            if (data.isSellable !== undefined) updateData.isSellable = data.isSellable;
            if (data.image !== undefined) {
                updateData.image = data.image;
            }
            if (data.origin !== undefined) updateData.origin = data.origin;
            if (userId || data.updatedBy) updateData.updatedBy = userId || data.updatedBy;

            const updatedProduct = await tx.product.update({
                where: { id },
                data: updateData,
            });

            if (data.image !== undefined && existing.image && existing.image !== data.image) {
                // Background deletion abstracted away from the specific provider
                deleteFile(existing.image);
            }

            return updatedProduct;
        });

        return { success: true, data: result };
    } catch (error) {
        console.error('Error in updateProduct service:', error);
        return { success: false, message: 'An internal server error occurred while updating product.' };
    }
};

export const deleteProduct = async (id, deletedBy = null) => {
    try {
        const product = await prisma.product.findUnique({
            where: { id }
        });
        if (!product || product.is_deleted) {
            return { success: false, message: 'Product not found or has already been deleted' };
        }

        // Check if the product is used in any other entities
        const [bomCount, bomItemCount, orderLineCount, jobWorkCount, jobWorkItemCount] = await Promise.all([
            prisma.bom.count({ where: { productId: id, is_deleted: false } }),
            prisma.bomItem.count({ where: { productId: id, bom: { is_deleted: false } } }),
            prisma.orderLine.count({ where: { productId: id, order: { is_deleted: false } } }),
            prisma.jobWork.count({ where: { productId: id, is_deleted: false } }),
            prisma.jobWorkItem.count({ where: { productId: id, jobWork: { is_deleted: false } } })
        ]);

        const dependencies = [];
        if (bomCount > 0) dependencies.push('BOM (Main Product)');
        if (bomItemCount > 0) dependencies.push('BOM (Component)');
        if (orderLineCount > 0) dependencies.push('Order');
        if (jobWorkCount > 0) dependencies.push('Job Work (Main Product)');
        if (jobWorkItemCount > 0) dependencies.push('Job Work (Component)');

        if (dependencies.length > 0) {
            return { 
                success: false, 
                message: `Cannot delete product. It is currently being used in: ${dependencies.join(', ')}.` 
            };
        }

        const deletedProduct = await prisma.product.update({
            where: { id },
            data: {
                is_deleted: true,
                deletedAt: new Date(),
                deletedBy: deletedBy,
                image: null
            }
        });

        if (product.image) {
            deleteFile(product.image);
        }

        return { success: true, data: deletedProduct };
    } catch (error) {
        console.error('Error deleting product:', error);
        return { success: false, message: 'An internal error occurred while deleting the product' };
    }
};

export const getProductKpis = async () => {
    try {
        const [total, active, inactive, lowStock] = await Promise.all([
            prisma.product.count({ where: { is_deleted: false } }),
            prisma.product.count({ where: { is_deleted: false, isActive: true } }),
            prisma.product.count({ where: { is_deleted: false, isActive: false } }),
            prisma.product.count({ where: { is_deleted: false, stockQuantity: { lte: prisma.product.fields.lowStockThreshold } } })
        ]);

        return {
            success: true,
            data: { total, active, inactive, lowStock }
        };
    } catch (error) {
        console.error('Error in getProductKpis service:', error);
        return { success: false, message: 'An internal server error occurred while fetching KPIs.' };
    }
};

export const getProductBomUsage = async (id) => {
    try {
        if (typeof id !== 'string' || !id.trim()) {
            return { success: false, message: 'Product ID is required', status: 400 };
        }

        const product = await prisma.product.findUnique({
            where: { id: id.trim() },
            select: {
                id: true,
                name: true,
                code: true,
                is_deleted: true,
                unit: { select: { id: true, name: true, shortName: true } }
            }
        });

        if (!product || product.is_deleted) {
            return { success: false, message: 'Product not found', status: 404 };
        }

        const [mainBoms, componentUsages] = await Promise.all([
            prisma.bom.findMany({
                where: { productId: product.id, is_deleted: false },
                orderBy: { name: 'asc' },
                take: 200,
                select: {
                    id: true,
                    name: true,
                    note: true,
                    _count: { select: { items: true } }
                }
            }),
            prisma.bomItem.findMany({
                where: {
                    productId: product.id,
                    bom: {
                        is_deleted: false,
                        product: { is_deleted: false }
                    }
                },
                orderBy: { bom: { name: 'asc' } },
                take: 200,
                select: {
                    id: true,
                    quantity: true,
                    isIdentifier: true,
                    bom: {
                        select: {
                            id: true,
                            name: true,
                            product: {
                                select: {
                                    id: true,
                                    name: true,
                                    code: true,
                                    unit: { select: { id: true, name: true, shortName: true } }
                                }
                            },
                            _count: { select: { items: true } }
                        }
                    }
                }
            })
        ]);

        return {
            success: true,
            data: {
                product: {
                    id: product.id,
                    name: product.name,
                    code: product.code,
                    unit: product.unit
                },
                asMainProduct: mainBoms.map((b) => ({
                    bomId: b.id,
                    bomName: b.name,
                    itemsCount: b._count?.items || 0,
                    note: b.note || null
                })),
                asComponent: componentUsages.map((u) => ({
                    bomItemId: u.id,
                    bomId: u.bom.id,
                    bomName: u.bom.name,
                    quantity: u.quantity,
                    isIdentifier: Boolean(u.isIdentifier),
                    bomItemsCount: u.bom._count?.items || 0,
                    mainProduct: u.bom.product || null
                }))
            }
        };
    } catch (error) {
        console.error('Error in getProductBomUsage service:', error);
        return { success: false, message: 'An internal server error occurred while fetching product BOM usage.', status: 500 };
    }
};


