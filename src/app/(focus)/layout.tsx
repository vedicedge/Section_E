import { BreakPage } from '@/components/BreakPage';
import { breakForVisitor } from '@/lib/term-break-data';

/** No BreakClock here: a test already open when the break starts can still be finished and submitted. */
export default async function FocusLayout({ children }: { children: React.ReactNode }) {
  const closed = await breakForVisitor();
  if (closed) return <BreakPage info={closed} now={Date.now()} />;
  return <main id="main">{children}</main>;
}
