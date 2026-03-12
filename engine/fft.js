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

    const minPaddedLength = N * 4
    const closestBiggerPowOf2 = Math.ceil(Math.log2(Math.max(N, minPaddedLength)))
    const paddedN = Math.pow(2, closestBiggerPowOf2)

    // Okno Hanna z kompensacją amplitudy
    const windowedSignal = new Float64Array(paddedN)
    let windowSum = 0
    for (let i = 0; i < N; i++) {
        const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)))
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

function freqToNote(freq) {
    const A4 = 440
    const semitones = Math.round(12 * Math.log2(freq / A4))
    const midi = 69 + semitones
    const noteIndex = (midi % 12 + 12) % 12
    const octave = Math.floor(midi / 12) - 1
    return NOTE_NAMES[noteIndex] + octave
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

function findNote(samplingFreq, signal, numberOfNotes = 6) {
    const spectrum = fft(samplingFreq, signal)

    if (spectrum.x.length === 0) return []

    const freqStep = spectrum.freqStep
    const spectrumX = spectrum.x
    const spectrumY = spectrum.y

    // HPS na pełnym spektrum — numHarmonics = 3 (mniej agresywne dla akordów)
    const hpsSpectrum = hps(spectrumY, 3)

    // Zakres detekcji
    const LOW_FREQ = 50
    const HIGH_FREQ = 5000
    const lowBin = freqToBin(LOW_FREQ, freqStep)
    const highBin = Math.min(freqToBin(HIGH_FREQ, freqStep), hpsSpectrum.length - 1)

    // Próg szumowy — na podstawie zakresu detekcji
    let maxHps = 0
    for (let i = lowBin; i <= highBin; i++) {
        if (hpsSpectrum[i] > maxHps) maxHps = hpsSpectrum[i]
    }
    const noiseThreshold = maxHps * 0.02

    const detectedNotesFreqs = []
    const workingHps = Float64Array.from(hpsSpectrum)

    // Ile binów zerować wokół peaka — proporcjonalne do półtonu
    // Półton to mnożnik 2^(1/12) ≈ 1.0595, więc zerujemy ±3% częstotliwości
    function clearAroundFreq(arr, freq, ratio = 0.03) {
        const lo = Math.max(0, freqToBin(freq * (1 - ratio), freqStep))
        const hi = Math.min(arr.length - 1, freqToBin(freq * (1 + ratio), freqStep))
        for (let i = lo; i <= hi; i++) {
            arr[i] = 0
        }
    }

    for (let n = 0; n < numberOfNotes; n++) {
        // Znajdź maksimum w HPS w zakresie detekcji
        let maxIndex = lowBin
        let maxVal = -Infinity
        for (let i = lowBin; i <= highBin; i++) {
            if (workingHps[i] > maxVal) {
                maxVal = workingHps[i]
                maxIndex = i
            }
        }

        if (maxVal <= noiseThreshold) break

        // Interpolacja paraboliczna
        const interpolated = parabolicInterpolation(spectrumX, spectrumY, maxIndex)
        let fundamentalFreq = interpolated.freq

        // Sub-harmonic check — ale TYLKO jeśli sub-harmoniczna jest naprawdę silna
        // i jeszcze nie została wykryta
        for (let div = 2; div <= 3; div++) {
            const candidateFreq = fundamentalFreq / div
            if (candidateFreq < LOW_FREQ) continue

            const candidateBin = freqToBin(candidateFreq, freqStep)
            if (candidateBin < 0 || candidateBin >= spectrumY.length) continue

            // Sub-harmoniczna musi mieć co najmniej 40% amplitudy peaka w oryginalnym spektrum
            // ORAZ nie może być już wyzerowana w workingHps
            if (spectrumY[candidateBin] > spectrumY[maxIndex] * 0.4 &&
                workingHps[candidateBin] > noiseThreshold) {
                const subInterp = parabolicInterpolation(spectrumX, spectrumY, candidateBin)
                fundamentalFreq = subInterp.freq
                maxIndex = candidateBin
            }
        }

        if (fundamentalFreq < LOW_FREQ || fundamentalFreq > HIGH_FREQ) continue

        // Sprawdź duplikaty (ta sama nuta)
        let duplicate = false
        for (const existing of detectedNotesFreqs) {
            if (isSameNote(fundamentalFreq, existing)) {
                duplicate = true
                break
            }
        }

        if (!duplicate) {
            detectedNotesFreqs.push(fundamentalFreq)
        }

        // Wyzeruj fundamentalną i jej harmoniczne w workingHps
        for (let h = 1; h <= 8; h++) {
            clearAroundFreq(workingHps, fundamentalFreq * h)
        }
    }

    // Filtruj harmoniczne — ale używając muzycznych relacji (semitony), nie surowych ratio
    detectedNotesFreqs.sort((a, b) => a - b)
    const finalFreqs = []
    for (const freq of detectedNotesFreqs) {
        if (!isHarmonicOf(freq, finalFreqs)) {
            finalFreqs.push(freq)
        }
    }

    return finalFreqs.map((noteFreq) => freqToNote(noteFreq))
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { fft, hps, findNote, freqToNote, freqToBin }
}