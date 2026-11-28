import { z } from 'zod';

export const createProductSchema = z.object({
  name: z.string({
    required_error: 'Name is required',
  }).min(1, 'Name cannot be empty'),
  code: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  stockQuantity: z.number().nonnegative('Stock quantity must be positive').optional().default(0),
  lowStockThreshold: z.number().min(0).optional().default(10),
  categoryId: z.string({ required_error: 'Category is required' }).min(1, 'Category cannot be empty'),
  unitId: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  isActive: z.boolean().optional().default(true),
  isSellable: z.boolean().optional().default(true),
  image: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  origin: z.enum(['INDIA', 'IMPORT']).optional().default('INDIA'),
});

export const updateProductSchema = z.object({
  id: z.string({ required_error: 'Product ID is required' }),
  name: z.string().min(1, 'Name cannot be empty').optional(),
  code: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  stockQuantity: z.number().min(0, { message: 'Stock Quantity must be a positive number' }).optional(),
  lowStockThreshold: z.number().min(0).optional(),
  categoryId: z.string().min(1, 'Category cannot be empty').optional(),
  unitId: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  isActive: z.boolean().optional(),
  isSellable: z.boolean().optional(),
  image: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  origin: z.enum(['INDIA', 'IMPORT']).optional(),
});
