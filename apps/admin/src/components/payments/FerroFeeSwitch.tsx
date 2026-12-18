import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { Button, Dialog } from '@ferro-maps/ui'
import { db } from '../../lib/firebase'
import { submitConfigRequest } from '../../lib/configRequests'

/**
 * The £1.60 Ferro fee on every in-app payment (Nafiu, 18 Dec 2026).
 *
 * config/flags.ferroFee: missing or true = charged, false = not charged. The
 * server prices each new payment from it, and the apps (1.4.1 and later) read
 * it so the total on screen matches. The Stripe charge (1.5%) is not affected.
 * config/* cannot be written from a browser, so this goes through
 * configRequests like the app version and the banner.
 */
export default function FerroFeeSwitch() {
  const [on, setOn] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'config', 'flags'),
        (snap) => setOn(snap.data()?.ferroFee !== false),
        () => setOn(null),
      ),
    [],
  )

  async function apply() {
    if (on === null) return
    setBusy(true)
    setError(null)
    try {
      await submitConfigRequest('ferroFee', { on: !on })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.')
    } finally {
      setBusy(false)
    }
  }

  const state = on === null ? 'Checking…' : on ? 'On: £1.60 added to every payment' : 'Off: no Ferro fee'

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-subtle bg-surface-raised px-4 py-3">
      <div>
        <h2 className="text-base font-bold text-text-primary">Ferro fee</h2>
        <p className={`text-sm font-semibold ${on === false ? 'text-status-warning' : 'text-text-secondary'}`}>{state}</p>
        <p className="text-caption text-text-tertiary">
          Car parks, the Congestion Charge and airport drop-off. The 1.5% Stripe charge stays either way.
        </p>
      </div>
      <Button variant="secondary" disabled={on === null} onClick={() => setOpen(true)}>
        {on ? 'Turn the Ferro fee off' : 'Turn the Ferro fee on'}
      </Button>
      {error && !open && <p className="w-full text-sm text-status-danger">{error}</p>}

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={on ? 'Turn the Ferro fee off?' : 'Turn the Ferro fee on?'}
        description={
          on
            ? 'New payments will not include the £1.60 Ferro fee. Payments already made are not changed.'
            : 'New payments will include the £1.60 Ferro fee again.'
        }
      >
        <p className="text-body-sm text-text-secondary">
          Apps from 1.4.1 show the new total once they next open or come back to the screen. Older apps (1.4.0) still
          show £1.60 in the total, but the card is charged what the server says.
        </p>
        {error && <p className="mt-3 text-body-sm text-status-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void apply()}>
            {busy ? 'Saving…' : on ? 'Turn off' : 'Turn on'}
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
