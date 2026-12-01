import {onDocumentCreated} from "firebase-functions/v2/firestore";
import {getFirestore} from "firebase-admin/firestore";
import {handleDriverEmailRequest} from "./driverEmail";

// Queues the email in paymentNotifications. onPaymentNotificationCreated sends it.
export const onDriverEmailRequest = onDocumentCreated(
  {
    document: "driverEmailRequests/{requestId}",
    region: "europe-west2",
    retry: true,
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;
    await handleDriverEmailRequest(getFirestore(), snapshot.ref);
  },
);
