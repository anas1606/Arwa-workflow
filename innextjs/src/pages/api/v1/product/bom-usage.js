import { getProductBomUsage } from '@/services/product/product.service';
import { successResponse, errorResponse } from '@/lib/response';

export default async function handler(req, res) {
    const { method } = req;

    try {
        switch (method) {
            case 'GET': {
                const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
                if (!rawId) {
                    return errorResponse(res, 'Validation Error', 'Product ID is required', 400);
                }

                const result = await getProductBomUsage(rawId);
                if (result.success) {
                    return successResponse(res, 'Product BOM usage fetched successfully', result.data);
                }
                return errorResponse(res, result.message, null, result.status || 400);
            }

            default:
                res.setHeader('Allow', ['GET']);
                return errorResponse(res, `Method ${method} Not Allowed`, null, 405);
        }
    } catch (error) {
        console.error('API Error in Product BOM usage route:', error);
        return errorResponse(res, 'Internal Server Error', error.message, 500);
    }
}
