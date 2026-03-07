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

    const signalToProcess = new Float32Array(N)

    signal.forEach((element, i) => { //hann window
        const multiplier = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)))
        signalToProcess[i] = (element * multiplier)
    });

    const even = signalToProcess.filter((_, i) => i % 2 === 0)
    const odd = signalToProcess.filter((_, i) => i % 2 === 1)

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
function fft(samplingFreq, signal) {
    const N = signal.length

    if (N === 1) {
        return signal
    }
    const closestBiggerPowOf2 = Math.ceil(Math.log2(N))
    const numOfAdditionalEmptySamples = Math.pow(2, closestBiggerPowOf2) - N
    for (let _ = 0; _ < numOfAdditionalEmptySamples; _++) {
        signal.push(0.0)
    }

    const toCalculate = signal.map((a) => {
        return { im: 0, re: a }
    })
    const spectrum = calculateFFT(toCalculate)
    const spectrumY = spectrum.map((e, i) => {
        let amp = (Math.sqrt(e.re * e.re + e.im * e.im) / N)
        if (i !== 0) {
            amp = amp * 2
        }
        return amp
    })
    const spectrumX = spectrum.map((_, i) => i * samplingFreq / N)
    const half = Math.floor(N / 2)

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

export function findNote(samplingFreq, signal) {
    const spectrum = fft(samplingFreq, signal)
    let hps = hps(spectrum)

    let index = 0;
    let maxVal = -Infinity
    for(let i = 0; i < hps.length; i ++) {
        if(hps[i] > maxVal) {
            maxVal = hps[i]
            index = i
        }
    }
    console.log(spectrum.x[index])
}