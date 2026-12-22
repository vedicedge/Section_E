import { adminDelete } from '@/lib/http';
import { deletePromotion } from '@/lib/extras';

export const DELETE = adminDelete(deletePromotion);
