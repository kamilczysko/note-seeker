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
        const notes = findNote(sampleRate, Array.from(sound).slice(startSample, endSample), 8)
        const chord = calculateIntervals(notes)
        document.getElementById("resultChord").innerText = chord
        document.getElementById("notes").innerText = notes.filter((note) => note != '')
    })
    const notes = [...new Set(findNote(sampleRate, sound, 8))]
    const chord = calculateIntervals(notes)
    document.getElementById("resultChord").innerText = chord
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

document.getElementById("chordManualInput").oninput = () => {
    const notes = document.getElementById("chordManualInput").value;
    const chord = calculateIntervals(notes.split(",").map(note => note.trim().toUpperCase()).filter(note => note.length > 0));
    document.getElementById("resultChordFromManual").innerText = chord;
};

document.getElementById("chordNameInput").oninput = () => {
    const chordName = document.getElementById("chordNameInput").value;
    const notes = getNotesFromChord(chordName);
    document.getElementById("notesFromChord").innerText = notes.join(", ");
    const canonical = calculateIntervals(notes);
    document.getElementById("canonicalChordFromChordName").innerText = canonical ?? "";
};

function removeSilence(signal, sampleRate) {
    // Trim low-energy frames so pitch detection / playback aren't affected by silence.
    const frameSize = Math.max(256, Math.floor(sampleRate * 0.02)); // ~20ms
    const frameCount = Math.floor(signal.length / frameSize);
    if (frameCount <= 0) return signal;

    const rmsByFrame = new Float32Array(frameCount);
    let maxRms = 0;

    for (let f = 0; f < frameCount; f++) {
        const start = f * frameSize;
        let sumSq = 0;
        for (let i = 0; i < frameSize; i++) {
            const v = signal[start + i];
            sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / frameSize);
        rmsByFrame[f] = rms;
        if (rms > maxRms) maxRms = rms;
    }

    const threshold = maxRms * 0.12;
    if (!isFinite(threshold) || threshold <= 0) return signal;

    let startFrame = -1;
    let endFrame = -1;
    for (let f = 0; f < frameCount; f++) {
        if (rmsByFrame[f] >= threshold) {
            startFrame = f;
            break;
        }
    }

    for (let f = frameCount - 1; f >= 0; f--) {
        if (rmsByFrame[f] >= threshold) {
            endFrame = f;
            break;
        }
    }

    // If we couldn't detect any "non-silent" frames, keep the original signal.
    if (startFrame === -1 || endFrame === -1 || endFrame < startFrame) return signal;

    // Keep a small padding around the detected region.
    const paddingSeconds = 0.04;
    const paddingFrames = Math.floor((paddingSeconds * sampleRate) / frameSize);
    const startSample = Math.max(0, (startFrame - paddingFrames) * frameSize);
    const endSample = Math.min(signal.length, (endFrame + 1 + paddingFrames) * frameSize);

    const trimmedDurationSeconds = (endSample - startSample) / sampleRate;
    // If the trimming becomes too aggressive, frequency resolution drops and note picking gets unstable.
    if (trimmedDurationSeconds < 1.0) return signal;

    return signal.slice(startSample, endSample);
}

let isRecording = false;
let activeStopRecording = null;
let activeCountdownInterval = null;

document.getElementById("record").onclick = async () => {
    const recordBtn = document.getElementById("record");
    const playBtn = document.getElementById("play");

    if (isRecording) {
        if (activeStopRecording) activeStopRecording();
        return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Microphone recording is not supported in this browser.");
        return;
    }

    const originalHTML = recordBtn.innerHTML;
    const originalPlayDisabled = playBtn ? playBtn.disabled : false;

    isRecording = true;
    activeStopRecording = null;

    if (playBtn) playBtn.disabled = true;
    recordBtn.classList.add("recording");

    const DURATION_SECONDS = 5; // max length; user can stop earlier by pressing the button again
    const PROCESSOR_BUFFER_SIZE = 4096;
    const startedAtMs = Date.now();
    const endsAtMs = startedAtMs + DURATION_SECONDS * 1000;

    let stream = null;
    let audioCtx = null;
    let source = null;
    let processor = null;

    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioCtx = new AudioContext();
        source = audioCtx.createMediaStreamSource(stream);
        processor = audioCtx.createScriptProcessor(PROCESSOR_BUFFER_SIZE, 1, 1);

        const sampleRateLocal = audioCtx.sampleRate;
        const maxSamples = Math.floor(sampleRateLocal * DURATION_SECONDS);
        const samples = new Float32Array(maxSamples);
        let offset = 0;

        let done = false;
        let resolveDone;
        const donePromise = new Promise((resolve) => (resolveDone = resolve));

        const updateCountdown = () => {
            const remainingMs = endsAtMs - Date.now();
            const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
            recordBtn.innerText = `Recording ${remainingSeconds}s...`;
        };

        // Initial label + periodic update
        updateCountdown();
        if (activeCountdownInterval) clearInterval(activeCountdownInterval);
        activeCountdownInterval = setInterval(updateCountdown, 100);

        const stopRecording = () => {
            if (done) return;
            done = true;

    recordBtn.innerText = "Processing...";

            try {
                if (activeCountdownInterval) clearInterval(activeCountdownInterval);
                activeCountdownInterval = null;

                processor && processor.disconnect();
                source && source.disconnect();
                stream && stream.getTracks().forEach((t) => t.stop());
            } catch (e) {}

            try {
                if (audioCtx && audioCtx.state !== "closed") audioCtx.close();
            } catch (e) {}

            resolveDone();
        };
        activeStopRecording = stopRecording;

        processor.onaudioprocess = (e) => {
            if (done) return;
            const input = e.inputBuffer.getChannelData(0);
            const remaining = maxSamples - offset;
            if (remaining <= 0) {
                stopRecording();
                return;
            }

            const toCopy = Math.min(input.length, remaining);
            samples.set(input.subarray(0, toCopy), offset);
            offset += toCopy;

            if (offset >= maxSamples) {
                stopRecording();
            }
        };

        source.connect(processor);
        // Connect to destination so ScriptProcessor actually receives callbacks.
        processor.connect(audioCtx.destination);

        await donePromise;

        const recordedSignal = samples.subarray(0, offset);
        const cleanedSignal = removeSilence(recordedSignal, sampleRateLocal);

        // Populate the same globals used by the WAV flow,
        // so plot + playback work for the recorded audio.
        sound = cleanedSignal;
        sampleRate = sampleRateLocal;
        rangeStartInSeconds = 0;
        rangeDurationInSeconds = sound.length;

        // Plot the recorded/cleaned audio.
        const data = [[], []];
        for (let i = 0; i < sound.length; i++) {
            data[0].push(i / sampleRate);
            data[1].push(sound[i]);
        }

        refreshPlot(data, (start, duration) => {
            rangeStartInSeconds = start;
            rangeDurationInSeconds = duration;

            const startSample = rangeStartInSeconds * sampleRate;
            const endSample = (rangeDurationInSeconds + rangeStartInSeconds) * sampleRate;

            const slice = Array.from(sound).slice(startSample, endSample);
            const notes = findNote(sampleRate, slice, 8);
            const chord = calculateIntervals(notes);

            document.getElementById("resultChord").innerText = chord;
            document.getElementById("notes").innerText = notes.filter((note) => note != '');
        });

        // Initial recognition for the recorded/trimmed audio.
        const notes = [...new Set(findNote(sampleRate, sound, 8))].filter((n) => n !== "");
        const chord = calculateIntervals(notes);
        document.getElementById("notes").innerText = notes.filter((note) => note != '').join(", ");
        document.getElementById("resultChord").innerText = chord;
    } catch (err) {
        console.error(err);
        alert("Could not record audio: " + (err && err.message ? err.message : String(err)));
    } finally {
        isRecording = false;
        activeStopRecording = null;

        if (activeCountdownInterval) clearInterval(activeCountdownInterval);
        activeCountdownInterval = null;

        recordBtn.classList.remove("recording");
        recordBtn.innerHTML = originalHTML;
        if (playBtn) playBtn.disabled = originalPlayDisabled;
    }
};