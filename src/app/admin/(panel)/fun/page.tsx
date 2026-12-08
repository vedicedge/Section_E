import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/admin-guard';
import { listLiveForAdmin, listQueue, storageUsed } from '@/lib/fun/repo';
import { FunAdmin } from './FunAdmin';
import styles from '../../admin.module.css';

export const metadata: Metadata = { title: 'Fun corner · Admin' };
export const dynamic = 'force-dynamic';

/** The free Postgres plan's storage, for the "storage used" line. */
const PLAN_BYTES = 512 * 1024 * 1024;

export default async function AdminFun() {
  await requireAdminPage();
  const [queue, live, storage] = await Promise.all([listQueue(), listLiveForAdmin(), storageUsed()]);
  const mb = (storage.bytes / 1024 / 1024).toFixed(1);
  const pct = ((storage.bytes / PLAN_BYTES) * 100).toFixed(1);
  return (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <div>
          <h1 className={styles.title}>Fun corner</h1>
          <p className={styles.lede}>
            Memes and stickers students post. Nothing shows on the wall until you approve it; declined images are deleted straight away.
          </p>
          <p className={styles.dim} data-testid="fun-storage">
            Images use {mb} MB ({pct}% of the database’s 0.5 GB) · {storage.live} live · {storage.pending} waiting
          </p>
        </div>
      </header>
      <FunAdmin queue={queue} live={live} />
    </div>
  );
}
