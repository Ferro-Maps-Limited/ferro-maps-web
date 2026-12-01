import { assigneeLook, type AssigneeLook } from '../../lib/paymentDesk'

/* The colour key above the orders. Each name shows its colour and how many
   orders it has in this tab; pressing one shows only those. */
export default function AssigneeFilter({
  people, colours, counts, total, showing, onShow,
}: {
  people: string[]
  colours: Map<string, AssigneeLook>
  counts: (name: string | null) => number
  total: number
  showing: string | null | undefined
  onShow: (name: string | null | undefined) => void
}) {
  return (
    <div role="group" aria-label="Show orders for" className="flex flex-wrap items-center gap-2">
      {[undefined, ...people, null].map((name) => {
        const pressed = showing === name
        const look = name === undefined ? null : assigneeLook(name, colours)
        return (
          <button
            key={name === undefined ? 'everyone' : name ?? 'unassigned'}
            type="button"
            aria-pressed={pressed}
            onClick={() => onShow(pressed ? undefined : name)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm font-semibold ${
              pressed
                ? `border-text-primary ${look ? look.chip : 'bg-surface-sunken text-text-primary'}`
                : 'border-border-default bg-white text-text-secondary hover:bg-action-ghost-hover'
            }`}
          >
            {look && <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${look.dot}`} />}
            {name === undefined ? 'Everyone' : name ?? 'Unassigned'}
            <span className="tabular-nums text-text-tertiary">{name === undefined ? total : counts(name)}</span>
          </button>
        )
      })}
    </div>
  )
}
