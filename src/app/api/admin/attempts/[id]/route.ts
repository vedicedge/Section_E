import { adminDelete } from '@/lib/http';
import { deleteAttempt } from '@/lib/quizzes/repo';

/** Removing an attempt lets that student take the test again. */
export const DELETE = adminDelete(deleteAttempt);
