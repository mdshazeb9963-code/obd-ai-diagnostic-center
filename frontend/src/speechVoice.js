const SPEECH_LOCALES = {
  en: 'en-US',
  hi: 'hi-IN',
  'hi-Latn': 'en-IN',
  ur: 'ur-PK',
  te: 'te-IN',
  ar: 'ar-SA',
}

export function preferredSpeechVoice(synthesis, language = 'en') {
  if (typeof synthesis?.getVoices !== 'function') return null
  let voices
  try {
    voices = synthesis.getVoices()
  } catch {
    return null
  }
  if (!Array.isArray(voices)) return null

  // Use only a local voice so Listen keeps working offline and never sends code text elsewhere.
  const locale = SPEECH_LOCALES[language] || SPEECH_LOCALES.en
  const languageTag = locale.split('-')[0]
  const matchingVoices = voices.filter((voice) => voice.localService === true && new RegExp(`^${languageTag}([-_]|$)`, 'i').test(voice.lang || ''))
  return matchingVoices.find((voice) => /natural|enhanced|premium|neural/i.test(voice.name || ''))
    || matchingVoices.find((voice) => (voice.lang || '').replace('_', '-').toLowerCase() === locale.toLowerCase() && voice.default)
    || matchingVoices.find((voice) => voice.default)
    || matchingVoices[0]
    || null
}

export function waitForSpeechVoice(synthesis, language = 'en', timeoutMs = 1500) {
  const voice = preferredSpeechVoice(synthesis, language)
  if (voice) return Promise.resolve(voice)
  if (!synthesis || (typeof synthesis.addEventListener !== 'function' && !('onvoiceschanged' in synthesis))) return Promise.resolve(null)

  return new Promise((resolve) => {
    let timer
    let finished = false
    let previousHandler
    const cleanup = () => {
      clearTimeout(timer)
      if (typeof synthesis.removeEventListener === 'function') synthesis.removeEventListener('voiceschanged', check)
      if (synthesis.onvoiceschanged === propertyHandler) synthesis.onvoiceschanged = previousHandler || null
    }
    const finish = (result) => {
      if (finished) return
      finished = true
      cleanup()
      resolve(result)
    }
    const check = () => {
      const loadedVoice = preferredSpeechVoice(synthesis, language)
      if (loadedVoice) finish(loadedVoice)
    }
    const propertyHandler = (event) => {
      try { previousHandler?.call(synthesis, event) } finally { check() }
    }

    if (typeof synthesis.addEventListener === 'function') {
      synthesis.addEventListener('voiceschanged', check)
    } else {
      previousHandler = synthesis.onvoiceschanged
      synthesis.onvoiceschanged = propertyHandler
    }
    timer = setTimeout(() => finish(preferredSpeechVoice(synthesis, language)), timeoutMs)
    check()
  })
}
