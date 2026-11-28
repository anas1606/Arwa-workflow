import prisma from '@/lib/prisma';
import { getAllProducts } from '../product/product.service';

export const getAllCustomisations = async (page = 1, limit = 10, search = '', category = 'ALL') => {
    // Customisation uses product models, so we fetch products
    return await getAllProducts(page, limit, search, 'ALL', category, 'ALL', 'ALL');
};

export const getCustomisationKpis = async () => {
    try {
        const [totalProducts, totalBodyDesigns, totalColours, customerBrands, panelStickers] = await Promise.all([
            prisma.product.count({ where: { is_deleted: false } }),
            prisma.bodyDesign.count({ where: { is_deleted: false } }),
            prisma.colour.count({ where: { is_deleted: false } }),
            prisma.brand.count({ where: { is_deleted: false } }),
            prisma.sticker.count({ where: { is_deleted: false } }),
        ]);
        
        return {
            success: true,
            data: {
                totalProducts,
                totalBodyDesigns,
                totalColours,
                customerBrands,
                panelStickers
            }
        };
    } catch (error) {
        console.error('Error fetching customisation KPIs:', error);
        return { success: false, message: 'Failed to fetch customisation KPIs', error: error.message };
    }
};
