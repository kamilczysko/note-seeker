let sound = []
let sampleRate = 100

let rangeStartInSeconds = 0
let rangeDurationInSeconds = 0

document.getElementById("wavInput").onchange = async (e) => {
    const file = e.target.files[0];
    const arrayBuffer = await file.arrayBuffer();

    const audioCtx = new AudioContext();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const samples = audioBuffer.getChannelData(0)
    const data = [
        [],
        []
    ]

    sound = samples
    rangeDurationInSeconds = samples.length
    rangeStartInSeconds = 0
    sampleRate = audioBuffer.sampleRate
    
    samples.forEach((v, i) => {
        data[1].push(v)
        data[0].push(i / sampleRate)
    })

    refreshPlot(data, (start, duration) => {
        rangeStartInSeconds = start
        rangeDurationInSeconds = duration
        const startSample = rangeStartInSeconds * sampleRate
        const endSample = (rangeDurationInSeconds + rangeStartInSeconds) * sampleRate
        const notes = findNote(sampleRate, Array.from(sound).slice(startSample, endSample))
        calculateIntervals(notes)
        document.getElementById("notes").innerText = notes.filter((note) => note != '')
    })
    const notes = [...new Set(findNote(sampleRate, sound))]
    calculateIntervals(notes)
    document.getElementById("notes").innerText = notes.filter((note) => note != '')
};

let ctx = null
let playing = false
let startPlayingTimeRange = null
let startPlaying = null

function tick() {
    if (!playing) { return }
    if (ctx == null) { return }
    const t = ctx.currentTime - startPlaying
    playhead = t + startPlayingTimeRange
    uRanger.redraw()
    document.getElementById("timer").innerText = t.toFixed(3) + " s"
    requestAnimationFrame(tick)
}

document.getElementById("play").onclick = () => {
    if (sound == null || sound.length == 0) { return }
    if (!ctx) ctx = new AudioContext()

    const buffer = ctx.createBuffer(
        1,
        sound.length,
        sampleRate
    )

    buffer.copyToChannel(Float32Array.from(sound), 0)

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)

    src.onended = () => {
        document.getElementById("play").classList.remove("playing")
        playing = false
        playhead = startPlayingTimeRange
    }

    startPlaying = ctx.currentTime

    startPlayingTimeRange = rangeStartInSeconds

    src.start(0, rangeStartInSeconds, rangeDurationInSeconds / sampleRate)
    playing = true
    document.getElementById("play").classList.add("playing")
    tick()
}
