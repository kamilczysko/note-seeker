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

    if (N === 1) {
        return signal
    }
    const closestBiggerPowOf2 = Math.ceil(Math.log2(N))
    const numOfAdditionalEmptySamples = Math.pow(2, closestBiggerPowOf2) - N
    for (let _ = 0; _ < numOfAdditionalEmptySamples; _++) {
        signal.push(0.0)
    }

    const newN = signal.length

    const signalToProcess = new Float32Array(newN)

    signal.forEach((element, i) => { //hann window
        const multiplier = 0.5 * (1 - Math.cos(2 * Math.PI * i / (newN - 1)))
        signalToProcess[i] = (element * multiplier)
    });

    const toCalculate = Array.from(signalToProcess).map((a) => {
        return { im: 0, re: a }
    })
    const spectrum = calculateFFT(toCalculate)
    const spectrumY = spectrum.map((e, i) => {
        let amp = (Math.sqrt(e.re * e.re + e.im * e.im) / newN)
        if (i !== 0) {
            amp = amp * 2
        }
        return amp
    })
    const spectrumX = spectrum.map((_, i) => i * samplingFreq / newN)
    const half = Math.floor(newN / 2)

    const wholeSpectrum = { x: spectrumX.slice(0, half), y: spectrumY.slice(0, half) }
    const filteredSpectrum = { x: [], y: [] }
    const LOW_FREQ = 50
    const HIGH_FREQ = 2000
    for (let i = 0; i < wholeSpectrum.x.length; i++) {
        if (wholeSpectrum.x[i] >= LOW_FREQ && wholeSpectrum.x[i] <= HIGH_FREQ) {
            filteredSpectrum.x.push(wholeSpectrum.x[i])
            filteredSpectrum.y.push(wholeSpectrum.y[i])
        }
    }

    return filteredSpectrum
}

function hps(spectrum) {
    const hps = spectrum.y.slice()
    const HARMONICS = 5
    for (let h = 2; h <= HARMONICS; h++) {
        for (let i = 0; i < Math.floor(spectrum.y.length / h); i++) {
            hps[i] *= spectrum.y[i * h];
        }
    }
    return hps;
}

function findClosestBin(freq, spectrum) {

    let closest = 0
    let diff = Infinity

    for (let i = 0; i < spectrum.x.length; i++) {
        const d = Math.abs(spectrum.x[i] - freq)

        if (d < diff) {
            diff = d
            closest = i
        }
    }

    return closest
}

function filterNotes(freqs, tolerance = 5) {
    const sorted = freqs.slice().sort((a, b) => a - b);

    const filtered = [];

    for (let i = 0; i < sorted.length; i++) {
        let isHarmonic = false;

        for (let j = 0; j < filtered.length; j++) {
            const ratio = sorted[i] / filtered[j];
            for (let h = 2; h <= 6; h++) {
                if (Math.abs(ratio - h) < tolerance / 100) {
                    isHarmonic = true;
                    break;
                }
            }
            if (isHarmonic) break;
        }

        if (!isHarmonic) {
            filtered.push(sorted[i]);
        }
    }

    return filtered;
}

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"]

function freqToNote(freq){
    const A4 = 440
    const semitones = Math.round(12 * Math.log2(freq / A4))
    const midi = 69 + semitones
    const noteIndex = (midi % 12 + 12) % 12
    const octave = Math.floor(midi / 12) - 1
    return NOTE_NAMES[noteIndex] + octave
}

function findNote(samplingFreq, signal, numberOfNotes = 6) {
    const spectrum = fft(samplingFreq, signal)
    let hpsSpectrum = hps(spectrum)
    const detectedNotesFreqs = []

    const workingSpectrum = {
        x: spectrum.x.slice(),
        y: spectrum.y.slice()
    }

    const BIN_OFFSET = 5
    const MAX_HARMONICS = 10

    for (let n = 0; n < numberOfNotes; n++) {
        let maxIndex = 0
        let maxVal = -Infinity
        for (let i = 0; i < hpsSpectrum.length; i++) {
            if (hpsSpectrum[i] > maxVal) {
                maxVal = hpsSpectrum[i]
                maxIndex = i
            }
        }

        if (maxVal <= 0) break

        let fundamentalFreq = workingSpectrum.x[maxIndex]

        for (let div = 2; div <= MAX_HARMONICS; div++) {
            const candidateFreq = fundamentalFreq / div
            const closest = findClosestBin(candidateFreq, workingSpectrum)
            if (workingSpectrum.y[closest] > workingSpectrum.y[maxIndex] * 0.5) {
                fundamentalFreq = workingSpectrum.x[closest]
                maxIndex = closest
            }
        }

        detectedNotesFreqs.push(fundamentalFreq)

        for (let h = 1; h <= MAX_HARMONICS; h++) {
            const harmonicFreq = fundamentalFreq * h
            const closest = findClosestBin(harmonicFreq, workingSpectrum)
            for (let i = Math.max(0, closest - BIN_OFFSET); i <= Math.min(workingSpectrum.y.length - 1, closest + BIN_OFFSET); i++) {
                hpsSpectrum[i] = 0
                workingSpectrum.y[i] = 0
            }
        }
    }

    detectedNotesFreqs.sort((a, b) => a - b)
    return filterNotes(detectedNotesFreqs).map((noteFreq) => freqToNote(noteFreq))
}