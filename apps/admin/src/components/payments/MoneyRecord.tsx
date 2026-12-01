import { Card } from '@ferro-maps/ui'
import { londonTime, money, signedMoney, type MoneyRecordRow } from '../../lib/paymentDesk'

/* Every top-up and bank balance change, newest first, with who made it. */
export default function MoneyRecord({ rows }: { rows: MoneyRecordRow[] }) {
  return (
    <Card className="!p-5">
      <h2 className="text-base font-bold text-text-primary">Top-ups and balance changes</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-text-tertiary">Nothing recorded yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-border-default text-xs uppercase tracking-wide text-text-tertiary">
                <th className="py-2 pr-3 font-semibold">When</th>
                <th className="py-2 pr-3 font-semibold">What</th>
                <th className="py-2 pr-3 text-right font-semibold">Amount</th>
                <th className="py-2 pr-3 font-semibold">Note</th>
                <th className="py-2 font-semibold">By</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.kind}-${row.id}`} className="border-b border-border-subtle align-top last:border-0">
                  <td className="whitespace-nowrap py-2 pr-3 text-text-secondary">
                    {row.createdAtMs ? londonTime(row.createdAtMs) : '—'}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="font-semibold text-text-primary">
                      {row.kind === 'topup' ? 'Top-up' : 'Balance set'}
                    </span>
                    {row.status === 'pending' && <span className="ml-2 text-xs text-text-tertiary">Saving…</span>}
                    {row.status === 'error' && (
                      <span className="ml-2 text-xs text-status-danger">Refused: {row.error || 'not saved'}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
                    {row.kind === 'topup' ? (
                      <span className="font-semibold text-status-success">{signedMoney(row.amountPence)}</span>
                    ) : (
                      <>
                        <span className="font-semibold text-text-primary">{money(row.amountPence)}</span>
                        {row.changePence !== null && (
                          <span className="block text-xs text-text-tertiary">{signedMoney(row.changePence)}</span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-text-secondary">{row.note || '—'}</td>
                  <td className="py-2 text-text-secondary">{row.by || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
