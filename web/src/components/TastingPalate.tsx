/**
 * One group tasting's grouped palate: everyone's notes from that code read as
 * one drinker — the table's radar, mean rating, who tasted, and the bottles
 * the table liked best. Kept apart from the owner's own palate on the hub.
 */
import { topAxes, type TastingPalate as Palate } from '../lib/hub'
import { href } from '../lib/router'
import RadarChart from './RadarChart'

export default function TastingPalate({
  palate,
  /** Link favourites to their bottle pages (host only — the guest screen
   *  stays off detail pages, which call the recommender). */
  linkBottles = false,
}: {
  palate: Palate
  linkBottles?: boolean
}) {
  if (!palate.palate || palate.noteCount === 0) {
    return (
      <p className="text-muted text-sm">
        No notes yet. The table’s palate fills in as people log.
      </p>
    )
  }
  const leans = topAxes(palate.palate)
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
      <div className="mx-auto shrink-0">
        <RadarChart flavor={palate.palate} size={200} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <p className="text-muted text-[0.95rem] leading-relaxed">
          {palate.noteCount} {palate.noteCount === 1 ? 'note' : 'notes'} from{' '}
          {palate.tasters.length} {palate.tasters.length === 1 ? 'taster' : 'tasters'}
          {palate.avgRating != null && (
            <>
              , averaging{' '}
              <span className="text-warm tabular-nums">{palate.avgRating}</span> out of 10
            </>
          )}
          .{leans.length > 0 && <> The table leans {leans.join(' and ')}.</>}
        </p>
        {palate.favourites.length > 0 && (
          <div>
            <p className="font-display text-accent text-lg">Table favourites</p>
            <ol>
              {palate.favourites.map((f, i) => (
                <li
                  key={f.bottleId}
                  className="border-line-soft flex items-baseline gap-3 border-b py-2 last:border-b-0"
                >
                  <span className="text-muted w-4 shrink-0 text-xs tabular-nums">{i + 1}.</span>
                  {linkBottles ? (
                    <a
                      href={href.detail(f.bottleId)}
                      className="font-display text-fg hover:text-accent min-w-0 truncate transition-colors"
                    >
                      {f.name}
                    </a>
                  ) : (
                    <span className="font-display text-fg min-w-0 truncate">{f.name}</span>
                  )}
                  <span className="leader" aria-hidden />
                  <span className="text-muted shrink-0 text-xs tabular-nums">
                    <span className="font-display text-warm text-base">{f.avgRating}</span>, from{' '}
                    {f.noteCount}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="text-muted text-sm">
          <span className="italic">At the table:</span>{' '}
          {palate.tasters.map(([name, n]) => `${name} (${n})`).join(', ')}
        </p>
      </div>
    </div>
  )
}
