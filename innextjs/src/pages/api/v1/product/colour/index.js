import { getColours, createColour, getColourKpis } from "@/services/product/colour.service";
import { errorResponse, successResponse } from "@/lib/response";

export default async function handler(req, res) {
    switch (req.method) {
        case 'GET': {
            try {
                const { page = 1, limit = 10, search = '', status = 'ALL', minimal = 'false', kpi = 'false' } = req.query;

                if (kpi === 'true') {
                    const result = await getColourKpis();
                    if (result.success) return successResponse(res, "Colour KPIs fetched", result.data);
                    return errorResponse(res, result.message);
                }

                const result = await getColours(page, limit, search, status, minimal === 'true');
                if (result.success) return successResponse(res, "Colours fetched successfully", result.data, result.meta);
                return errorResponse(res, result.error);
            } catch (error) {
                console.error("Error in GET colour:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        case 'POST': {
            try {
                const userId = req.headers['x-user-id'];
                const result = await createColour(req.body, userId);
                if (result.success) return successResponse(res, "Colour created successfully", result.data, null, 201);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in POST colour:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        default:
            res.setHeader('Allow', ['GET', 'POST']);
            return res.status(405).end(`Method ${req.method} Not Allowed`);
    }
}
