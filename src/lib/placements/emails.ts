import 'server-only';
import { query } from '../db';
import { matchEmailLines, planEmailSave } from './email-match';

export { matchEmailLines, planEmailSave };

export async function saveStudentEmails(
  text: string,
): Promise<{ saved: number; unmatched: string[]; duplicates: string[]; conflicts: { email: string; rollNos: string[] }[] }> {
  const roster = await query<{ rollNo: string; name: string }>('SELECT roll_no AS "rollNo", name FROM students');
  const { matched, unmatched } = matchEmailLines(text, roster);
  const { updates, duplicates, conflicts } = planEmailSave(matched);
  await query(
    `UPDATE students s SET email = u.email, updated_at = now() FROM unnest($1::text[], $2::text[]) AS u(roll, email) WHERE s.roll_no = u.roll`,
    [updates.map((u) => u.rollNo), updates.map((u) => u.email)],
  );
  return { saved: updates.length, unmatched, duplicates, conflicts };
}
