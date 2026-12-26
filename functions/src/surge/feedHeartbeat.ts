import {logger} from "firebase-functions/logger";
import {FieldValue, type Firestore} from "firebase-admin/firestore";

/*
 * One document the admin live stats read. Surge jobs skip rewriting a pin
 * when only fetched_at would change, so this stamp is how the console still
 * sees that the sheet jobs ran.
 */
export const FEED_HEARTBEAT_DOC = "adminStats/feedHeartbeats";

export async function stampSurgeHeartbeat(db: Firestore, writer: string): Promise<void> {
  try {
    await db.doc(FEED_HEARTBEAT_DOC).set({
      surgeSheetAt: FieldValue.serverTimestamp(),
      surgeSheetWriter: writer,
    }, {merge: true});
  } catch (err) {
    logger.warn("surge heartbeat write skipped", {
      writer,
      name: err instanceof Error ? err.name : "unknown",
    });
  }
}
