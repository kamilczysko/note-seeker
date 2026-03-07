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
export function fft(samplingFreq, signal) {
    if (signal.length === 1) {
        return signal
    }
    const closestBiggerPowOf2 = Math.ceil(Math.log2(signal.length))
    const numOfAdditionalEmptySamples = Math.pow(2, closestBiggerPowOf2) - signal.length
    for (let _ = 0; _ < numOfAdditionalEmptySamples; _++) {
        signal.push(0.0)
    }

    const toCalculate = signal.map((a) => {
        return { im: 0, re: a }
    })
    const spectrum = calculateFFT(toCalculate)
    const spectrumY = spectrum.map((e, i) => {
        let amp = (Math.sqrt(e.re * e.re + e.im * e.im) / signal.length)
        if (i !== 0) {
            amp = amp * 2
        }
        return amp
    })
    const spectrumX = spectrum.map((_, i) => i * samplingFreq / signal.length)
    const half = Math.floor(signal.length / 2)

    return { x: spectrumX.slice(0, half), y: spectrumY.slice(0, half) }
}