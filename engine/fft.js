function complexAdd(a, b) {
    return { re: a.re + b.re, im: a.im + b.im }
}

function complexSub(a, b) {
    return { re: a.re - b.re, im: a.im - b.im }
}

function complexMul(a, b) {
    return {
        re: a.re * b.re - a.im * b.im,
        im: a.re * b.im + a.im * b.re
    }
}

function calculateFFT(signal) {
    const N = signal.length

    if (N === 1) {
        return [signal[0]]
    }

    const even = signal.filter((_, i) => i % 2 === 0)
    const odd = signal.filter((_, i) => i % 2 === 1)

    const evenSignal = calculateFFT(even)
    const oddSignal = calculateFFT(odd)

    const out = []

    for (let k = 0; k < N / 2; k++) {
        const angle = -2 * Math.PI * k / N

        const re = Math.cos(angle)
        const im = Math.sin(angle)
        const t = complexMul({ re: re, im: im }, oddSignal[k])
        out[k] = complexAdd(evenSignal[k], t)
        out[k + N / 2] = complexSub(evenSignal[k], t)
    }

    return out
}

function fft(samplingFreq, inputSignal) {
    const signal = Array.from(inputSignal.slice())
    const N = signal.length

    if (N <= 1) {
        return { x: [], y: [], complex: [], freqStep: 0 }
    }

    // Normalizacja sygnału - znajdź maksymalną amplitudę
    let maxAmp = 0
    for (let i = 0; i < N; i++) {
        const absVal = Math.abs(signal[i])
        if (absVal > maxAmp) maxAmp = absVal
    }

    // Normalizuj tylko jeśli sygnał nie jest zerowy
    if (maxAmp > 1e-10) {
        for (let i = 0; i < N; i++) {
            signal[i] = signal[i] / maxAmp
        }
    }

    const minPaddedLength = N * 4
    const closestBiggerPowOf2 = Math.ceil(Math.log2(Math.max(N, minPaddedLength)))
    const paddedN = Math.pow(2, closestBiggerPowOf2)

    // Okno Blackman-Harris (lepsze dla analizy muzycznej niż Hann)
    const windowedSignal = new Float64Array(paddedN)
    let windowSum = 0
    for (let i = 0; i < N; i++) {
        // Blackman-Harris 4-term window
        const a0 = 0.35875
        const a1 = 0.48829
        const a2 = 0.14128
        const a3 = 0.01168
        const phase = 2 * Math.PI * i / (N - 1)
        const w = a0 - a1 * Math.cos(phase) + a2 * Math.cos(2 * phase) - a3 * Math.cos(3 * phase)
        windowedSignal[i] = signal[i] * w
        windowSum += w
    }

    const windowCompensation = N / windowSum

    const toCalculate = Array.from(windowedSignal).map((a) => {
        return { im: 0, re: a }
    })

    const spectrum = calculateFFT(toCalculate)
    const half = Math.floor(paddedN / 2)

    const spectrumY = new Float64Array(half)
    const spectrumX = new Float64Array(half)

    const freqStep = samplingFreq / paddedN

    for (let i = 0; i < half; i++) {
        let amp = Math.sqrt(spectrum[i].re * spectrum[i].re + spectrum[i].im * spectrum[i].im) / N
        if (i !== 0) {
            amp = amp * 2
        }
        spectrumY[i] = amp * windowCompensation
        spectrumX[i] = i * freqStep
    }

    // Zwracamy PEŁNE spektrum (od binu 0) — filtracja zakresu robi się osobno
    return { x: spectrumX, y: spectrumY, complex: spectrum, freqStep: freqStep }
}

/**
 * Interpolacja paraboliczna na skali logarytmicznej
 */
function parabolicInterpolation(spectrumX, spectrumY, peakIndex) {
    if (peakIndex <= 0 || peakIndex >= spectrumY.length - 1) {
        return { freq: spectrumX[peakIndex], amp: spectrumY[peakIndex] }
    }

    const alpha = Math.log(spectrumY[peakIndex - 1] + 1e-30)
    const beta = Math.log(spectrumY[peakIndex] + 1e-30)
    const gamma = Math.log(spectrumY[peakIndex + 1] + 1e-30)

    const denom = alpha - 2 * beta + gamma
    if (Math.abs(denom) < 1e-30) {
        return { freq: spectrumX[peakIndex], amp: spectrumY[peakIndex] }
    }

    const p = 0.5 * (alpha - gamma) / denom

    const freqStep = spectrumX[1] - spectrumX[0]
    const interpolatedFreq = spectrumX[peakIndex] + p * freqStep

    return { freq: interpolatedFreq, amp: spectrumY[peakIndex] }
}

/**
 * HPS na PEŁNYM spektrum (zaczynającym się od 0 Hz).
 * Dzięki temu indeks i * h poprawnie odpowiada częstotliwości h * f.
 */
function hps(spectrumY, numHarmonics = 4) {
    const len = spectrumY.length
    const hpsResult = new Float64Array(len)

    for (let i = 0; i < len; i++) {
        hpsResult[i] = Math.log(spectrumY[i] + 1e-30)
    }

    for (let h = 2; h <= numHarmonics; h++) {
        const limit = Math.floor(len / h)
        for (let i = 0; i < limit; i++) {
            hpsResult[i] += Math.log(spectrumY[i * h] + 1e-30)
        }
        for (let i = limit; i < len; i++) {
            hpsResult[i] = -Infinity
        }
    }

    const result = new Float64Array(len)
    for (let i = 0; i < len; i++) {
        result[i] = hpsResult[i] === -Infinity ? 0 : Math.exp(hpsResult[i])
    }

    return result
}

function freqToBin(freq, freqStep) {
    return Math.round(freq / freqStep)
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

function freqToNote(freq, includeOctave = false) {
    const A4 = 440
    const semitones = Math.round(12 * Math.log2(freq / A4))
    const midi = 69 + semitones
    const noteIndex = (midi % 12 + 12) % 12
    const octave = Math.floor(midi / 12) - 1

    if (includeOctave) {
        return NOTE_NAMES[noteIndex] + octave
    }
    return NOTE_NAMES[noteIndex]
}

function freqToSemitone(freq) {
    const A4 = 440
    return 12 * Math.log2(freq / A4)
}

/**
 * Sprawdza czy dwie częstotliwości odpowiadają tej samej nucie
 * (w obrębie pół półtonu)
 */
function isSameNote(f1, f2) {
    return Math.abs(freqToSemitone(f1) - freqToSemitone(f2)) < 0.5
}

/**
 * Sprawdza czy freq jest harmoniczną (2x, 3x, ...) jakiejś częstotliwości z listy
 */
function isHarmonicOf(freq, fundamentals) {
    for (const fund of fundamentals) {
        for (let h = 2; h <= 6; h++) {
            // Sprawdzamy czy freq ≈ h * fund (tolerancja: pół półtonu)
            const expected = fund * h
            if (Math.abs(freqToSemitone(freq) - freqToSemitone(expected)) < 0.5) {
                return true
            }
        }
    }
    return false
}

function findNote(samplingFreq, signal, numberOfNotes = 8) {
    const spectrum = fft(samplingFreq, signal)

    if (spectrum.x.length === 0) return []

    const freqStep = spectrum.freqStep
    const spectrumX = spectrum.x
    const spectrumY = spectrum.y

    // Zakres detekcji
    const LOW_FREQ = 50
    const HIGH_FREQ = 4200
    const lowBin = freqToBin(LOW_FREQ, freqStep)
    const highBin = Math.min(freqToBin(HIGH_FREQ, freqStep), spectrumY.length - 1)

    // Znajdź maksimum w oryginalnym spektrum
    let maxAmp = 0
    for (let i = lowBin; i <= highBin; i++) {
        if (spectrumY[i] > maxAmp) maxAmp = spectrumY[i]
    }

    // Próg: 8% maksimum w oryginalnym spektrum
    const noiseThreshold = maxAmp * 0.08

    // Znajdź wszystkie lokalne maksima w oryginalnym spektrum
    const peaks = []
    for (let i = lowBin + 5; i <= highBin - 5; i++) {
        // Sprawdź czy to lokalne maksimum (porównaj z 5 sąsiadami z każdej strony)
        let isLocalMax = spectrumY[i] > noiseThreshold

        for (let offset = 1; offset <= 5 && isLocalMax; offset++) {
            if (spectrumY[i] <= spectrumY[i - offset] || spectrumY[i] <= spectrumY[i + offset]) {
                isLocalMax = false
            }
        }

        if (isLocalMax) {
            const interpolated = parabolicInterpolation(spectrumX, spectrumY, i)
            peaks.push({
                freq: interpolated.freq,
                amp: interpolated.amp,
                bin: i
            })
        }
    }

    // Sortuj według amplitudy (malejąco)
    peaks.sort((a, b) => b.amp - a.amp)

    // Funkcja sprawdzająca czy freq jest harmoniczną którejś z fundamentalnych
    // WAŻNE: Harmoniczne to wielokrotności całkowite (2x, 3x, 4x...)
    // NIE mylić z relacjami muzycznymi (kwinty, tercje itp.)
    function isHarmonicOfAny(freq, fundamentals) {
        for (const fund of fundamentals) {
            // Sprawdź harmoniczne od 2 do 5
            for (let h = 2; h <= 5; h++) {
                const expectedFreq = fund * h
                const ratio = freq / expectedFreq
                // Sprawdź czy stosunek jest bliski 1.0 (±2%)
                // To jest bardziej precyzyjne niż semitony dla harmonicznych
                if (ratio > 0.98 && ratio < 1.02) {
                    return true
                }
            }
        }
        return false
    }

    const detectedFreqs = []
    const detectedNotes = new Set()

    // Przetwarzaj peaki od najsilniejszego
    for (const peak of peaks) {
        if (detectedNotes.size >= numberOfNotes) break

        const freq = peak.freq

        // Pomiń jeśli to harmoniczna już wykrytej częstotliwości
        if (detectedFreqs.length > 0 && isHarmonicOfAny(freq, detectedFreqs)) {
            continue
        }

        const noteName = freqToNote(freq, false)

        // Sprawdź czy już mamy tę nutę (bez względu na oktawę)
        if (detectedNotes.has(noteName)) {
            // Mamy już tę nutę - sprawdź czy nowa jest znacząco silniejsza
            const existingIdx = detectedFreqs.findIndex(f =>
                freqToNote(f, false) === noteName
            )
            if (existingIdx >= 0) {
                const existingPeak = peaks.find(p => Math.abs(p.freq - detectedFreqs[existingIdx]) < 1)
                // Zastąp tylko jeśli nowa jest co najmniej 30% silniejsza
                if (existingPeak && peak.amp > existingPeak.amp * 1.3) {
                    detectedFreqs[existingIdx] = freq
                }
            }
            continue
        }

        // Dodaj nową nutę
        detectedFreqs.push(freq)
        detectedNotes.add(noteName)
    }

    // Dodatkowa filtracja - usuń nuty które są zbyt słabe w porównaniu do najsilniejszej
    if (detectedFreqs.length > 0) {
        // Znajdź najsilniejszy peak
        let maxPeakAmp = 0
        for (const freq of detectedFreqs) {
            const peakData = peaks.find(p => Math.abs(p.freq - freq) < 1)
            if (peakData && peakData.amp > maxPeakAmp) {
                maxPeakAmp = peakData.amp
            }
        }

        // Usuń nuty słabsze niż 15% najsilniejszej
        const minAcceptableAmp = maxPeakAmp * 0.15
        const filteredFreqs = []
        const filteredNotes = new Set()

        for (const freq of detectedFreqs) {
            const peakData = peaks.find(p => Math.abs(p.freq - freq) < 1)
            if (peakData && peakData.amp >= minAcceptableAmp) {
                filteredFreqs.push(freq)
                filteredNotes.add(freqToNote(freq, false))
            }
        }

        // Sortuj według częstotliwości
        filteredFreqs.sort((a, b) => a - b)

        // Zwróć nazwy nut BEZ oktawy
        return filteredFreqs.map((freq) => freqToNote(freq, false))
    }

    return []
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { fft, hps, findNote, freqToNote, freqToBin }
}