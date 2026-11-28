import prisma from "@/lib/prisma";

export const getColours = async (page = 1, limit = 10, search = '', statusFilter = 'ALL', minimal = false) => {
    try {
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const take = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));
        const skip = (pageNum - 1) * take;

        const where = { is_deleted: false };

        if (typeof search === 'string' && search.trim()) {
            where.name = { contains: search.trim(), mode: 'insensitive' };
        }

        if (statusFilter === 'ACTIVE') {
            where.isActive = true;
        } else if (statusFilter === 'INACTIVE') {
            where.isActive = false;
        }

        const selectFields = minimal ? {
            id: true,
            name: true,
            type: true
        } : {
            id: true,
            name: true,
            type: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
            createdBy: true,
            updatedBy: true
        };

        const [colours, total] = await Promise.all([
            prisma.colour.findMany({
                where,
                select: selectFields,
                skip,
                take,
                orderBy: { name: 'asc' }
            }),
            prisma.colour.count({ where })
        ]);

        let mappedData = colours;

        if (!minimal && colours.length > 0) {
            const userIds = [...new Set(colours.flatMap(c => [c.createdBy, c.updatedBy]).filter(Boolean))];
            const users = userIds.length > 0 ? await prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, username: true }
            }) : [];
            const userMap = {};
            users.forEach(u => { userMap[u.id] = u.username; });
            mappedData = colours.map(c => ({
                ...c,
                createdByName: c.createdBy ? userMap[c.createdBy] || '-' : '-',
                updatedByName: c.updatedBy ? userMap[c.updatedBy] || '-' : null,
            }));
        }

        return {
            success: true,
            data: mappedData,
            meta: {
                total,
                page: pageNum,
                limit: take,
                totalPages: Math.ceil(total / take) || 1
            }
        };
    } catch (error) {
        console.error("Error in getColours:", error);
        return { success: false, error: "Failed to fetch colours" };
    }
};

export const createColour = async (data, userId = null) => {
    try {
        const trimmedName = typeof data?.name === 'string' ? data.name.trim() : '';
        if (!trimmedName) {
            return { success: false, message: 'Colour name is required' };
        }

        const type = data?.type || 'STANDARD';
        if (!['STANDARD', 'NON_STANDARD'].includes(type)) {
            return { success: false, message: 'Invalid colour type' };
        }

        const existing = await prisma.colour.findFirst({
            where: { name: { equals: trimmedName, mode: 'insensitive' }, is_deleted: false }
        });
        if (existing) {
            return { success: false, message: 'A colour with this name already exists' };
        }

        const colour = await prisma.colour.create({
            data: {
                name: trimmedName,
                type,
                isActive: data.isActive !== undefined ? (data.isActive === true || data.isActive === 'true') : true,
                createdBy: userId || null
            }
        });
        return { success: true, data: colour };
    } catch (error) {
        console.error("Error in createColour:", error);
        return { success: false, message: error.message };
    }
};

export const updateColour = async (id, data, userId = null) => {
    try {
        const existing = await prisma.colour.findFirst({
            where: { id, is_deleted: false }
        });
        if (!existing) {
            return { success: false, message: 'Colour not found' };
        }

        const updateData = {};

        if (data.name !== undefined) {
            const trimmedName = typeof data.name === 'string' ? data.name.trim() : '';
            if (!trimmedName) {
                return { success: false, message: 'Colour name is required' };
            }
            const duplicate = await prisma.colour.findFirst({
                where: { name: { equals: trimmedName, mode: 'insensitive' }, is_deleted: false, NOT: { id } }
            });
            if (duplicate) {
                return { success: false, message: 'A colour with this name already exists' };
            }
            updateData.name = trimmedName;
        }

        if (data.type !== undefined) {
            if (!['STANDARD', 'NON_STANDARD'].includes(data.type)) {
                return { success: false, message: 'Invalid colour type' };
            }
            updateData.type = data.type;
        }

        if (data.isActive !== undefined) {
            updateData.isActive = data.isActive === true || data.isActive === 'true';
        }
        if (userId) {
            updateData.updatedBy = userId;
        }

        const colour = await prisma.colour.update({ where: { id }, data: updateData });
        return { success: true, data: colour };
    } catch (error) {
        console.error("Error in updateColour:", error);
        return { success: false, message: error.message };
    }
};

export const deleteColour = async (id, userId = null) => {
    try {
        const existing = await prisma.colour.findFirst({ where: { id, is_deleted: false } });
        if (!existing) {
            return { success: false, message: 'Colour not found' };
        }

        await prisma.colour.update({
            where: { id },
            data: { is_deleted: true, deletedAt: new Date(), deletedBy: userId || null }
        });
        return { success: true, data: { id } };
    } catch (error) {
        console.error("Error in deleteColour:", error);
        return { success: false, message: error.message };
    }
};

export const getColourKpis = async () => {
    try {
        const [total, active, inactive] = await Promise.all([
            prisma.colour.count({ where: { is_deleted: false } }),
            prisma.colour.count({ where: { is_deleted: false, isActive: true } }),
            prisma.colour.count({ where: { is_deleted: false, isActive: false } })
        ]);
        return { success: true, data: { total, active, inactive } };
    } catch (error) {
        console.error("Error in getColourKpis:", error);
        return { success: false, message: error.message };
    }
};
