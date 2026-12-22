import { adminDelete } from '@/lib/http';
import { deleteKeyDate } from '@/lib/key-dates';

export const DELETE = adminDelete(deleteKeyDate);
