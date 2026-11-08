// One complete public Deck fixture; journeys override only their scenario data.
function controlledDeck(id, overrides = {}) {
  return {
    id, name: 'Deck ' + id, tags: ['tag-' + id], count: 0,
    cover: null, palette: null, pinned: false, coverOverride: null,
    freshness: 'current', lastChecked: 1, failure: null, retryAt: null,
    completeness: 'Complete', state: 'idle', reason: null,
    sort: 'popular', adult: false, kept: false, lastViewed: 0, newCount: 0,
    downloadState: 'idle', downloadError: null, downloaded: 0, downloadTotal: 0,
    ...overrides
  }
}

module.exports = { controlledDeck }
