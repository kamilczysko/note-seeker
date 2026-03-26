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

    let maxAmp = 0
    for (let i = 0; i < N; i++) {
        const absVal = Math.abs(signal[i])
        if (absVal > maxAmp) maxAmp = absVal
    }

    if (maxAmp > 1e-10) {
        for (let i = 0; i < N; i++) {
            signal[i] = signal[i] / maxAmp
        }
    }

    const minPaddedLength = N * 4
    const closestBiggerPowOf2 = Math.ceil(Math.log2(Math.max(N, minPaddedLength)))
    const paddedN = Math.pow(2, closestBiggerPowOf2)

    const windowedSignal = new Float64Array(paddedN)
    let windowSum = 0
    for (let i = 0; i < N; i++) {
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

    return { x: spectrumX, y: spectrumY, complex: spectrum, freqStep: freqStep }
}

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

function isSameNote(f1, f2) {
    return Math.abs(freqToSemitone(f1) - freqToSemitone(f2)) < 0.5
}

function isHarmonicOf(freq, fundamentals) {
    for (const fund of fundamentals) {
        for (let h = 2; h <= 6; h++) {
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

    // Use harmonic product spectrum to suppress higher harmonics and
    // better estimate fundamentals in real microphone recordings.
    // Lower harmonic product count so fundamentals are not suppressed too aggressively.
    const spectrumHpsY = hps(spectrumY, 3)

    const LOW_FREQ = 50
    const HIGH_FREQ = 4200
    const lowBin = freqToBin(LOW_FREQ, freqStep)
    const highBin = Math.min(freqToBin(HIGH_FREQ, freqStep), spectrumY.length - 1)

    let maxAmp = 0
    for (let i = lowBin; i <= highBin; i++) {
        if (spectrumHpsY[i] > maxAmp) maxAmp = spectrumHpsY[i]
    }

    // Lower threshold so quieter chord tones (like 9ths / 5ths) don't get dropped.
    const noiseThreshold = maxAmp * 0.035

    const peaks = []
    for (let i = lowBin + 5; i <= highBin - 5; i++) {
        let isLocalMax = spectrumHpsY[i] > noiseThreshold

        // Less strict neighborhood check helps when peaks are broad or slightly shifted.
        for (let offset = 1; offset <= 3 && isLocalMax; offset++) {
            if (
                spectrumHpsY[i] <= spectrumHpsY[i - offset] ||
                spectrumHpsY[i] <= spectrumHpsY[i + offset]
            ) {
                isLocalMax = false
            }
        }

        if (isLocalMax) {
            // Use original spectrum for interpolation (more stable frequency estimate),
            // but keep HPS for peak selection.
            const interpolated = parabolicInterpolation(spectrumX, spectrumY, i)
            peaks.push({
                freq: interpolated.freq,
                amp: interpolated.amp,
                bin: i
            })
        }
    }

    peaks.sort((a, b) => b.amp - a.amp)

    const detectedFreqs = []
    const detectedNotes = new Set()

    for (const peak of peaks) {
        if (detectedNotes.size >= numberOfNotes) break

        const freq = peak.freq

        const noteName = freqToNote(freq, false)

        if (detectedNotes.has(noteName)) {
            const existingIdx = detectedFreqs.findIndex(f =>
                freqToNote(f, false) === noteName
            )
            if (existingIdx >= 0) {
                const existingPeak = peaks.find(p => Math.abs(p.freq - detectedFreqs[existingIdx]) < 1)
                if (existingPeak && peak.amp > existingPeak.amp * 1.3) {
                    detectedFreqs[existingIdx] = freq
                }
            }
            continue
        }

        detectedFreqs.push(freq)
        detectedNotes.add(noteName)
    }

    if (detectedFreqs.length > 0) {
        let maxPeakAmp = 0
        for (const freq of detectedFreqs) {
            const peakData = peaks.find(p => Math.abs(p.freq - freq) < 1)
            if (peakData && peakData.amp > maxPeakAmp) {
                maxPeakAmp = peakData.amp
            }
        }

        // Allow lower-amplitude notes (otherwise some chord tones disappear).
        // With HPS we often get a smaller dynamic range, so keep this lenient.
        const minAcceptableAmp = maxPeakAmp * 0.05
        const filteredFreqs = []
        const filteredNotes = new Set()

        for (const freq of detectedFreqs) {
            const peakData = peaks.find(p => Math.abs(p.freq - freq) < 1)
            if (peakData && peakData.amp >= minAcceptableAmp) {
                filteredFreqs.push(freq)
                filteredNotes.add(freqToNote(freq, false))
            }
        }

        filteredFreqs.sort((a, b) => a - b)
        const resultNotes = filteredFreqs.map((freq) => freqToNote(freq, false))

        return resultNotes
    }

    return []
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { fft, hps, findNote, freqToNote, freqToBin }
}