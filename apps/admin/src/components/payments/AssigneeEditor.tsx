import { useState } from 'react'
import { X } from 'lucide-react'
import { assigneeColours, assigneeLook, cleanAssignees } from '../../lib/paymentDesk'

type Run = (id: string, work: () => Promise<void>, ok: string) => Promise<boolean>

/* The names the Assigned list offers, for example the bot and each VA. */
export default function AssigneeEditor({
  names, busy, run, onSave, onClose,
}: {
  names: string[]
  busy: string | null
  run: Run
  onSave: (names: string[]) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(names)
  const [adding, setAdding] = useState('')
  const colours = assigneeColours(draft)

  function add() {
    const next = cleanAssignees([...draft, adding])
    setDraft(next)
    setAdding('')
  }

  return (
    <div className="rounded-card border border-border-default bg-white p-4">
      <p className="text-sm font-semibold text-text-primary">Who can be assigned</p>
      <p className="mt-0.5 text-xs text-text-tertiary">Each name has its own colour on the orders.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {draft.length === 0 && <span className="text-sm text-text-tertiary">No names yet.</span>}
        {draft.map((name) => (
          <span
            key={name}
            className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-2.5 pr-1 text-sm font-semibold ${assigneeLook(name, colours).chip}`}
          >
            <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${assigneeLook(name, colours).dot}`} />
            {name}
            <button
              type="button"
              aria-label={`Remove ${name}`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full opacity-70 hover:bg-white/60 hover:opacity-100"
              onClick={() => setDraft(draft.filter((item) => item !== name))}
            >
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          if (adding.trim()) add()
        }}
      >
        <input
          aria-label="Name to add"
          value={adding}
          maxLength={40}
          onChange={(event) => setAdding(event.target.value)}
          placeholder="Add a name"
          className="rounded-button border border-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ferro-primary"
        />
        <button
          type="submit"
          disabled={!adding.trim() || draft.length >= 20}
          className="rounded-button border border-border-default px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover disabled:opacity-40"
        >
          Add
        </button>
        <div className="flex gap-2 sm:ml-auto">
          <button
            type="button"
            disabled={busy === 'assignees'}
            className="rounded-button bg-ferro-primary px-4 py-2 text-sm font-semibold text-white hover:bg-action-primary-hover disabled:opacity-40"
            onClick={() => {
              const next = cleanAssignees(adding.trim() ? [...draft, adding] : draft)
              void run('assignees', () => onSave(next), 'Names saved.').then((done) => {
                if (done) onClose()
              })
            }}
          >
            Save names
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-button border border-border-default px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
