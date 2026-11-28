import { getBodyDesigns, createBodyDesign, getBodyDesignKpis } from "@/services/product/bodyDesign.service";
import { errorResponse, successResponse } from "@/lib/response";

export default async function handler(req, res) {
    switch (req.method) {
        case 'GET': {
            try {
                const { page = 1, limit = 10, search = '', status = 'ALL', minimal = 'false', kpi = 'false' } = req.query;

                if (kpi === 'true') {
                    const result = await getBodyDesignKpis();
                    if (result.success) return successResponse(res, "Body design KPIs fetched", result.data);
                    return errorResponse(res, result.message);
                }

                const result = await getBodyDesigns(page, limit, search, status, minimal === 'true');
                if (result.success) return successResponse(res, "Body designs fetched successfully", result.data, result.meta);
                return errorResponse(res, result.error);
            } catch (error) {
                console.error("Error in GET body-design:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        case 'POST': {
            try {
                const userId = req.headers['x-user-id'];
                const result = await createBodyDesign(req.body, userId);
                if (result.success) return successResponse(res, "Body design created successfully", result.data, null, 201);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in POST body-design:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        default:
            res.setHeader('Allow', ['GET', 'POST']);
            return res.status(405).end(`Method ${req.method} Not Allowed`);
    }
}
