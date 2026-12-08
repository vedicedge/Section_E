import type { FunPost } from '@/lib/fun/repo';

/** Classmates see the poster's name, never their roll number. */
export function withoutRoll({ rollNo: _roll, ...post }: FunPost): Omit<FunPost, 'rollNo'> {
  return post;
}
