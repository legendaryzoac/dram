/**
 * "Bottles like this" / "Coffees like this" — renders a RecommendationResult
 * end to end:
 *
 *   - the recommender layer as the column's hint, in plain language
 *     ("matched on tasting notes"), with a one-line blurb under the title,
 *   - the `narration` prose, when the narrated layer produced it, leading
 *     the column as a quoted note (bottle names in it link to their pages),
 *   - the ranked same-family recommendations as Rows (match % + `reason`),
 *   - an "Across the aisle" section bridging coffee ↔ the cabinet whenever
 *     the other family has matches (`crossFamily`),
 *   - a soft notice when the result is `degraded` (a lower layer answered).
 */
import { useEffect, useState } from 'react'
import type {
  Recommendation,
  RecommendationBasis,
  RecommendationResult,
} from '../lib/types'
import { isCoffee } from '../lib/types'
import { getApi } from '../lib/api'
import { href, navigate } from '../lib/router'
import Narration from './Narration'
import { Notice, Row, SectionTitle, Spinner } from './ui'

/** Plain-language hint + blurb for each recommender basis. */
const BASIS_META: Record<RecommendationBasis, { label: string; blurb: string }> = {
  structured: {
    label: 'matched on metadata',
    blurb: 'Ranked by structured similarity — region, type, and flavor tags.',
  },
  text: {
    label: 'matched on tasting notes',
    blurb:
      'Ranked by what these actually taste like, from your written tasting notes.',
  },
  narrated: {
    label: 'narrated',
    blurb: 'Picked by reasoning over your whole tasting history.',
  },
}

export default function RecommendationsPanel({
  bottleId,
  bottleType,
}: {
  bottleId: string
  /** The target's beverage type — drives coffee-vs-cabinet copy. */
  bottleType: string
}) {
  const [result, setResult] = useState<RecommendationResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  // No reset-in-effect: the panel is remounted (keyed) whenever the target
  // bottle or its notes change, so mount state is already blank.
  useEffect(() => {
    let live = true
    getApi()
      .getRecommendations(bottleId)
      .then((r) => {
        if (live) {
          setResult(r)
          setError(null)
        }
      })
      .catch((e) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [bottleId])

  const coffee = isCoffee(bottleType)
  // Tolerate a not-yet-redeployed API that predates the crossFamily field.
  const crossFamily = result?.crossFamily ?? []
  const basis = result ? BASIS_META[result.basis] : null

  // No box: the column sits beside the tasting notes as the second half of
  // one page, its heading on a rule like theirs.
  return (
    <section>
      <div className="border-line mb-3 border-b">
        <SectionTitle hint={basis?.label ?? 'recommender'}>
          {coffee ? 'Coffees like this' : 'Bottles like this'}
        </SectionTitle>
      </div>
      {basis && <p className="text-muted mb-4 text-xs">{basis.blurb}</p>}

      {error && <Notice>Couldn’t load recommendations: {error}</Notice>}
      {!result && !error && (
        <Spinner label={coffee ? 'Scoring the shelf…' : 'Scoring the cabinet…'} />
      )}

      {result && (
        <div className="flex flex-col gap-4">
          {result.degraded && (
            <Notice tone="soft">
              The fuller recommender was unavailable, so these come from a simpler
              match.
            </Notice>
          )}

          {/* The narrated pick leads, as a quoted note: the paragraph in the
              reading face, one brass Bodoni quotation mark in the margin. */}
          {result.narration && (
            <figure className="border-line-soft relative border-b pt-1 pb-7 pl-9">
              <span
                aria-hidden
                className="font-display text-accent absolute -top-2 left-0 text-[3.5rem] leading-none"
              >
                “
              </span>
              <blockquote className="text-fg text-[1.05rem] leading-[1.7]">
                <Narration
                  text={result.narration}
                  links={[...result.recommendations, ...crossFamily].map(
                    (r) => ({ name: r.name, id: r.bottleId }),
                  )}
                />
              </blockquote>
            </figure>
          )}

          {result.recommendations.length === 0 ? (
            <p className="text-muted text-sm">
              {coffee
                ? 'Nothing close enough to recommend yet. Log a few more coffees.'
                : 'Nothing close enough to recommend yet. Log a few more bottles.'}
            </p>
          ) : (
            <RecList recs={result.recommendations} />
          )}

          {crossFamily.length > 0 && (
            <div className="mt-4">
              <div className="border-line mb-3 border-b">
                <SectionTitle
                  hint={coffee ? 'from the cabinet' : 'from the coffee bar'}
                >
                  Across the aisle
                </SectionTitle>
              </div>
              <p className="text-muted mb-2 text-xs">
                {coffee
                  ? 'Pours whose tasting profile echoes this coffee.'
                  : 'Coffees whose tasting profile echoes this pour.'}
              </p>
              <RecList recs={crossFamily} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function RecList({ recs }: { recs: Recommendation[] }) {
  return (
    <ol className="flex flex-col">
      {recs.map((rec, i) => (
        <li key={rec.bottleId}>
          <Row
            rank={i + 1}
            name={rec.name}
            score={rec.score}
            reason={rec.reason}
            onOpen={() => navigate(href.detail(rec.bottleId))}
          />
        </li>
      ))}
    </ol>
  )
}
