import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BreakPage } from '@/components/BreakPage';
import { isAdmin } from '@/lib/session';
import { FIRST_BREAK } from '@/lib/term-break';
import { termBreak } from '@/lib/term-break-data';

export const metadata: Metadata = { title: 'Break page' };
export const dynamic = 'force-dynamic';

/** The admin's preview of the break page, whether or not the break is on. Everyone else goes home. */
export default async function BreakPreview() {
  if (!(await isAdmin())) redirect('/');
  return <BreakPage info={(await termBreak()) ?? FIRST_BREAK} now={Date.now()} preview />;
}
