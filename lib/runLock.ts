import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";

const LOCK_GRACE_MS = 5_000;

/**
 * Sperrt einen laufenden Arbeitslauf für genau einen Schritt, damit Admin-Direktlauf
 * und Cron nicht gleichzeitig arbeiten. Nur Läufe mit status "running" werden gesperrt.
 */
export async function acquireRunLock(reference: FirebaseFirestore.DocumentReference, deadlineAt: number) {
  return getAdminDatabase().runTransaction(async (transaction) => {
    const document = await transaction.get(reference);
    if (!document.exists || document.get("status") !== "running") return false;
    if (Number(document.get("lockedUntil") || 0) > Date.now()) return false;
    transaction.update(reference, { lockedUntil: deadlineAt + LOCK_GRACE_MS });
    return true;
  });
}
