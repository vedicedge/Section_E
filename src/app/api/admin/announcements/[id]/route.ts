import { adminDelete } from '@/lib/http';
import { deleteAnnouncement } from '@/lib/announcements';

export const DELETE = adminDelete(deleteAnnouncement);
