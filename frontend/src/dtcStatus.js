const CODE_PATTERN = /\b([PCBU])\s*([0-3])\s*([A-F0-9])\s*([A-F0-9])\s*([A-F0-9])\b/gi
const STATUS_PATTERN = /\b(NO\s+|NOT\s+)?(CURRENT|PRESENT|ACTIVE|HISTORY|HISTORICAL|PAST|PREVIOUS|CLEARED|INACTIVE|PERMANENT|PENDING|STORED)\b/gi
const CURRENT_STATUSES = new Set(['CURRENT', 'PRESENT', 'ACTIVE'])

function statusOf(markerInfo) {
  const marker = markerInfo?.match || markerInfo
  if (!marker) return 'UNKNOWN'
  if (marker[1]) return 'NON_CURRENT'
  const valueAfter = markerInfo?.line?.slice(marker.index + marker[0].length, marker.index + marker[0].length + 24) || ''
  if (/^\s*["']?\s*[:=]\s*["']?(?:false|no|0|inactive|off)\b/i.test(valueAfter)) return 'NON_CURRENT'
  return CURRENT_STATUSES.has(marker[2].toUpperCase()) ? 'CURRENT' : 'NON_CURRENT'
}

function markersIn(line) {
  const normalized = line.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ')
  return [...normalized.matchAll(STATUS_PATTERN)].map((match) => ({ match, line: normalized }))
}

function nearestStatus(markers, index) {
  let nearest = null
  let distance = Infinity
  for (const marker of markers) {
    const nextDistance = Math.abs(marker.match.index - index)
    if (nextDistance < distance) {
      nearest = marker
      distance = nextDistance
    }
  }
  return nearest
}

/** Return only codes the scanner explicitly labels current/present/active. */
export function extractCurrentDtcCodes(text = '') {
  const codeStatuses = new Map()
  let sectionStatus = 'UNKNOWN'

  for (const line of String(text).split(/\r?\n/)) {
    for (const segment of line.split(/[;|]/)) {
      const codes = [...segment.matchAll(CODE_PATTERN)]
      const markers = markersIn(segment)

      if (codes.length) {
        for (const codeMatch of codes) {
          const code = codeMatch.slice(1).join('').toUpperCase()
          const status = statusOf(nearestStatus(markers, codeMatch.index))
          const resolvedStatus = markers.length ? status : sectionStatus
          if (!codeStatuses.has(code) || resolvedStatus === 'CURRENT') codeStatuses.set(code, resolvedStatus)
        }
      } else if (markers.length) {
        sectionStatus = statusOf(markers.at(-1))
      }
    }
  }

  const codes = [...codeStatuses.entries()]
  return {
    currentCodes: codes.filter(([, status]) => status === 'CURRENT').map(([code]) => code),
    omittedCodes: codes.filter(([, status]) => status !== 'CURRENT').map(([code]) => code),
    foundCodes: codes.map(([code]) => code),
  }
}
