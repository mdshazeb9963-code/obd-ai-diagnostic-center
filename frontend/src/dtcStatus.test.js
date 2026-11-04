import { describe, expect, it } from 'vitest'
import { extractCurrentDtcCodes } from './dtcStatus.js'

describe('current-only DTC extraction', () => {
  it('includes explicitly present codes and skips history and pending codes', () => {
    const parsed = extractCurrentDtcCodes(`Current Codes:\nP0300\nPresent: C1241\nHistory Codes:\nP0420\nPending DTCs:\nP0171`)
    expect(parsed.currentCodes).toEqual(['P0300', 'C1241'])
    expect(parsed.omittedCodes).toEqual(['P0420', 'P0171'])
  })

  it('does not label status-unknown codes as current', () => {
    const parsed = extractCurrentDtcCodes('P0300, P0420')
    expect(parsed.currentCodes).toEqual([])
    expect(parsed.omittedCodes).toEqual(['P0300', 'P0420'])
  })

  it('reads inline CSV and JSON-style statuses and de-duplicates codes', () => {
    const parsed = extractCurrentDtcCodes('{"current_codes":["P0300"],"history_codes":["P0420"],"P0300 status":"active"}')
    expect(parsed.currentCodes).toEqual(['P0300'])
    expect(parsed.omittedCodes).toEqual(['P0420'])
  })

  it('treats explicitly inactive or not-current codes as non-current', () => {
    const parsed = extractCurrentDtcCodes('P0300 not current\nP0420 inactive')
    expect(parsed.currentCodes).toEqual([])
    expect(parsed.omittedCodes).toEqual(['P0300', 'P0420'])
  })

  it('respects false status values in JSON exports', () => {
    const parsed = extractCurrentDtcCodes('{"code":"P0300","current":false}\n{"code":"P0420","active":true}')
    expect(parsed.currentCodes).toEqual(['P0420'])
    expect(parsed.omittedCodes).toEqual(['P0300'])
  })
})
