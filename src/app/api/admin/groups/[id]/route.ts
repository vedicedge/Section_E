import { adminDelete } from '@/lib/http';
import { deleteGroupSet } from '@/lib/groups/repo';

export const DELETE = adminDelete(deleteGroupSet);
