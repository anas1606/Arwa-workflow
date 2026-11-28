import { updateColour, deleteColour } from "@/services/product/colour.service";
import { errorResponse, successResponse } from "@/lib/response";

export default async function handler(req, res) {
    const { id } = req.query;
    if (!id) return errorResponse(res, 'ID is required', null, 400);

    const userId = req.headers['x-user-id'];

    switch (req.method) {
        case 'PUT': {
            try {
                const result = await updateColour(id, req.body, userId);
                if (result.success) return successResponse(res, "Colour updated successfully", result.data);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in PUT colour:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        case 'DELETE': {
            try {
                const result = await deleteColour(id, userId);
                if (result.success) return successResponse(res, "Colour deleted successfully", result.data);
                return errorResponse(res, result.message);
            } catch (error) {
                console.error("Error in DELETE colour:", error);
                return errorResponse(res, "Internal server error");
            }
        }
        default:
            res.setHeader('Allow', ['PUT', 'DELETE']);
            return res.status(405).end(`Method ${req.method} Not Allowed`);
    }
}

