import {onDocumentCreated} from "firebase-functions/v2/firestore";
import {getFirestore} from "firebase-admin/firestore";
import {handleFundingBalance} from "./authorityDesk";

export const onFundingBalanceRequest = onDocumentCreated(
  {
    document: "fundingBalanceRequests/{requestId}",
    region: "europe-west2",
    retry: true,
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;
    await handleFundingBalance(getFirestore(), snapshot.ref);
  },
);
