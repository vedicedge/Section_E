import { adminDelete } from '@/lib/http';
import { deleteStudyMaterial } from '@/lib/study';

export const DELETE = adminDelete(deleteStudyMaterial);
