import {onDocumentCreated} from "firebase-functions/v2/firestore";
import {getFirestore} from "firebase-admin/firestore";
import {handleStripeBalanceRequest} from "./stripeBalance";
import {ensureFerroStripeAccount, openStripeClient, stripeSecretKey} from "./stripeClient";

export const onStripeBalanceRequest = onDocumentCreated(
  {
    document: "stripeBalanceRequests/{requestId}",
    region: "europe-west2",
    secrets: [stripeSecretKey],
    retry: false,
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;
    const db = getFirestore();
    await handleStripeBalanceRequest(db, snapshot.ref, async () => {
      const raw = await openStripeClient(db, stripeSecretKey.value());
      await ensureFerroStripeAccount(() => raw.accounts.retrieve(null));
      return raw.balance.retrieve();
    });
  },
);
