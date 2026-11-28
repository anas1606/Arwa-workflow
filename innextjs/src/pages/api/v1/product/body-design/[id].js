import { updateBodyDesign, deleteBodyDesign } from "@/services/product/bodyDesign.service";
import { errorResponse, successResponse } from "@/lib/response";

export default async function handler(req, res) {
    const { id } = req.query;
    if (!id) return errorResponse(res, 'ID is required', null, 400);

    const userId = req.headers['x-user-id'];

    switch (req.method) {
        case 'PUT': {
            try {
                const result = await updateBodyDesign(id, req.body, userId);
                if (result.success) return successResponse(res, "Body design updated successfully", result.data);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in PUT body-design:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        case 'DELETE': {
            try {
                const result = await deleteBodyDesign(id, userId);
                if (result.success) return successResponse(res, "Body design deleted successfully", result.data);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in DELETE body-design:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        default:
            res.setHeader('Allow', ['PUT', 'DELETE']);
            return res.status(405).end(`Method ${req.method} Not Allowed`);
    }
}

