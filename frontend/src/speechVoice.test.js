import { describe, expect, it, vi } from 'vitest'
import { preferredSpeechVoice, waitForSpeechVoice } from './speechVoice.js'

describe('offline speech voice selection', () => {
  it('waits for the browser voice list to load before returning a local Arabic voice', async () => {
    const voices = []
    const listeners = new Set()
    const synthesis = {
      getVoices: vi.fn(() => voices),
      addEventListener: vi.fn((event, listener) => listeners.add(listener)),
      removeEventListener: vi.fn((event, listener) => listeners.delete(listener)),
    }
    const pendingVoice = waitForSpeechVoice(synthesis, 'ar', 100)
    const arabicVoice = { name: 'Arabic Natural', lang: 'ar-EG', localService: true, default: false }
    voices.push(arabicVoice)
    listeners.forEach((listener) => listener())

    await expect(pendingVoice).resolves.toBe(arabicVoice)
    expect(synthesis.removeEventListener).toHaveBeenCalledOnce()
  })

  it('never selects a remote-only voice for offline playback', async () => {
    const remoteVoice = { name: 'Arabic Neural', lang: 'ar-SA', localService: false, default: true }
    const synthesis = { getVoices: () => [remoteVoice] }

    expect(preferredSpeechVoice(synthesis, 'ar')).toBeNull()
    await expect(waitForSpeechVoice(synthesis, 'ar', 1)).resolves.toBeNull()
  })

  it('matches an installed Urdu voice using its language tag', () => {
    const urduVoice = { name: 'Urdu Local', lang: 'ur-PK', localService: true, default: true }
    expect(preferredSpeechVoice({ getVoices: () => [urduVoice] }, 'ur')).toBe(urduVoice)
  })
})
