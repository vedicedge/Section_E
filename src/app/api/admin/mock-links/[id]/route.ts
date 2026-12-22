import { adminDelete } from '@/lib/http';
import { deleteMockLink } from '@/lib/extras';

export const DELETE = adminDelete(deleteMockLink);
