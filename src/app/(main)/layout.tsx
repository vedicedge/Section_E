import { BreakNotice } from '@/components/BreakNotice';
import { BreakPage } from '@/components/BreakPage';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { breakForVisitor } from '@/lib/term-break-data';

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const closed = await breakForVisitor();
  if (closed) return <BreakPage info={closed} now={Date.now()} />;
  return (
    <>
      <BreakNotice />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
