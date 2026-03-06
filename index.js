let sound = []
let sampleRate = 100

let rangeStart = 0
let rangeDuration = 0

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
    samples.forEach((v, i) => {
        data[1].push(v)
        data[0].push(i / audioBuffer.sampleRate)
    })

    refreshPlot(data, (start, duration) => {
        rangeStart = start
        rangeDuration = duration
    })
    sound = samples
    rangeDuration = samples.length
    sampleRate = audioBuffer.sampleRate
};

let ctx = null
let playing = false
let startPlayingTime = null

function tick() {
    if (!playing) { return }
    if (ctx == null) { return }
    const t = ctx.currentTime - startPlayingTime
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
    }

    src.start(0, rangeStart / sampleRate, rangeDuration / sampleRate)
    playing = true
    startPlayingTime = ctx.currentTime
    document.getElementById("play").classList.add("playing")
    tick()
}
