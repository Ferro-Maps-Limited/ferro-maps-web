import {createHash} from "crypto";
import type {Firestore} from "firebase-admin/firestore";
import {ParkingPaymentError} from "./contract";
import {addDays, londonInstant, londonMoment} from "./tariffNow";

/*
 * Airport drop-off charges, paid through Ferro (Nafiu, 2 Dec 2026).
 *
 * The UK Airports zones bill by number plate after the visit, and every one
 * wants paying by midnight the day after it. The driver names the zone, the
 * day, the car and, where the charge depends on it, the minutes in the zone.
 * The server prices it from the zone's published visit tariff (`vt`, see
 * privateSheet/visitTariff.ts), never from the phone. Ferro then pays the
 * airport by hand from the desk before the deadline. Each payment is one
 * entry: a driver may drop off several times a day. Off until
 * config/payments.airportVisits is exactly true.
 */

export const AIRPORT_VISIT_REF = /^[A-Za-z0-9-]{8,64}$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export async function airportVisitsOn(db: Firestore): Promise<boolean> {
  return (await db.doc("config/payments").get()).get("airportVisits") === true;
}

export interface AirportVisitDay {
  /* The last day the airport takes payment, and the instant it ends (midnight, London). */
  deadlineDay: string;
  deadlineAtMs: number;
}

/* Today's and yesterday's visits can be paid, until midnight the day after the visit. */
export function airportVisitDay(nowMs: number, visitDay: string): AirportVisitDay {
  if (!DAY_KEY.test(visitDay) || addDays(visitDay, 0) !== visitDay) {
    throw new ParkingPaymentError("invalid-argument", "This payment request isn't valid.");
  }
  const today = londonMoment(nowMs).day;
  if (visitDay > today) {
    throw new ParkingPaymentError("invalid-argument", "You can pay for a visit today or yesterday.");
  }
  const deadlineDay = addDays(visitDay, 1);
  if (today > deadlineDay) {
    throw new ParkingPaymentError("past-deadline",
      "It's too late to pay this charge in FerroMaps. If the airport sends a charge notice, pay it on their site.");
  }
  return {deadlineDay, deadlineAtMs: londonInstant(addDays(deadlineDay, 1), 0)};
}

/*
 * One visit is one charge. `visitRef` is the phone's id for this visit, so a
 * retry finds the same payment. The id hides the registration.
 */
export function airportVisitId(placeId: string, visitDay: string, plate: string, visitRef: string): string {
  const digest = createHash("sha256").update(`${placeId}:${visitDay}:${plate}:${visitRef}`).digest("hex");
  return `air_${digest.slice(0, 32)}`;
}
