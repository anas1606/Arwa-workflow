import { getLastOrderLineSpecs } from '@/services/order/order.service';
import { successResponse, errorResponse } from '@/lib/response';

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', ['GET']);
        return errorResponse(res, `Method ${req.method} Not Allowed`, null, 405);
    }

    try {
        const { customerId, productId, excludeOrderId } = req.query;
        if (!customerId || !productId) {
            return errorResponse(res, 'customerId and productId are required', null, 400);
        }

        const result = await getLastOrderLineSpecs(customerId, productId, excludeOrderId || null);
        if (result.success) {
            return successResponse(res, 'Last specs fetched successfully', result.data);
        }
        return errorResponse(res, 'Failed to fetch last specs', result.message);
    } catch (error) {
        console.error('API Error in Order last-specs route:', error);
        return errorResponse(res, 'Internal Server Error', error.message, 500);
    }
}

