const CHORD_TEMPLATES = {
    major: {
        "maj": [0,4,7],
        "maj7": [0,4,7,11],
        "maj9": [0,4,7,11,2],
        "maj13": [0,4,7,11,2,9]
    },
    minor: {
        "m": [0,3,7],
        "m7": [0,3,7,10],
        "m9": [0,3,7,10,2],
        "m11": [0,3,7,10,2,5],
        "m13": [0,3,7,10,2,5,9]
    },
    dominant: {
        "7": [0,4,7,10],
        "9": [0,4,7,10,2],
        "11": [0,4,7,10,2,5],
        "13": [0,4,7,10,2,5,9]
    },
    sus: {
        "sus2": [0,2,7],
        "sus4": [0,5,7]
    }
};

function matchChordTemplate(intervals, base) {
    const templates = CHORD_TEMPLATES[base];
    let bestMatch = null;
    let maxHits = -1;
    for (let [name, pattern] of Object.entries(templates)) {
        const hits = pattern.filter(i => Array.from(intervals).includes(i)).length;
        if (hits > maxHits) {
            maxHits = hits;
            bestMatch = name;
        }
    }

    return bestMatch;
}

function calculateIntervals(notes) {
    let uniqeNotes = Array.from(new Set(notes)).map((note) => ({ note: note, number: NOTE_NAMES.indexOf(note) }))
    const notesIntervals = []
    for (let note of uniqeNotes) {
        const intervals = []
        for (let n of uniqeNotes) {
            let diff = n.number - note.number
            if (diff < 0) {
                diff += 12
            }
            intervals.push(diff)
        }
        notesIntervals.push({ note: note, intervals: intervals.sort((a, b) => a - b) })
    }
    return detectFinalChord(notesIntervals)
}

const has = (intervals, i) => intervals.includes(i);

function normalizeIntervals(intervals) {
    return Array.from(new Set(intervals)).sort((a, b) => a - b);
}

function detectBase(intervals) {
    const hasMinor3 = has(intervals, 3);
    const hasMajor3 = has(intervals, 4);

    if (hasMajor3) return "major";
    if (hasMinor3) return "minor";

    if (has(intervals, 2) || has(intervals, 5)) return "sus";

    return null; // np. unknown
}

function detectExtensions(intervals, base) {
    const res = [];

    if (has(intervals, 11)) res.push("maj7");
    else if (has(intervals, 10)) res.push("7");

    if (has(intervals, 2)) res.push("9");
    if (has(intervals, 5)) res.push("11");
    if (has(intervals, 9)) res.push("13");

    return res;
}

function detectAlterations(intervals) {
    const res = [];

    if (has(intervals, 1)) res.push("b9");
    if (has(intervals, 3)) res.push("#9");
    if (has(intervals, 6)) res.push("b5");
    if (has(intervals, 8)) res.push("#5");

    return res;
}

function scoreChord(intervals, base, extensions) {
    let score = 0;

    if (has(intervals, 3) || has(intervals, 4)) score += 5;

    if (has(intervals, 10) || has(intervals, 11)) score += 4;

    if (has(intervals, 2)) score += 3;
    if (has(intervals, 5)) score += 3;
    if (has(intervals, 9)) score += 2;

    if (has(intervals, 0)) score += 3;

    const allowed = getAllowed(intervals, base, extensions);
    for (let i of intervals) {
        if (!allowed.includes(i)) {
            score -= 2;
        }
    }

    return score;
}

function getAllowed(intervals, base, extensions) {
    let allowed = [0];

    if (base === "major") allowed.push(4, 7);
    if (base === "minor") allowed.push(3, 7);

    if (extensions.includes("7")) allowed.push(10);
    if (extensions.includes("maj7")) allowed.push(11);
    if (extensions.includes("9")) allowed.push(2);
    if (extensions.includes("11")) allowed.push(5);
    if (extensions.includes("13")) allowed.push(9);

    return allowed;
}

function formatChord(c) {
    let name = c.root;

    if (c.base === "minor") name += "m";

    if (c.extensions.includes("maj7")) name += "maj7";
    else if (c.extensions.includes("7")) name += "7";

    if (c.extensions.includes("9")) name += "9";
    if (c.extensions.includes("11")) name += "11";
    if (c.extensions.includes("13")) name += "13";

    if (c.alterations.length) {
        name += "(" + c.alterations.join(",") + ")";
    }

    return name;
}

function detectFinalChord(allIntervals) {
    const candidates = [];

    for (const noteData of allIntervals) {
        const intervals = Array.from(normalizeIntervals(noteData.intervals));
        const root = noteData.note.note;

        const base = detectBase(intervals);
        if (!base) continue;

        const templateName = matchChordTemplate(intervals, base);

        if (!templateName) continue;

        candidates.push({
            root,
            base,
            templateName,
            intervals,
            score: scoreChord(intervals, base, [])
        });
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    let name = best.root;
    if (best.base === "minor") name += "m";
    if ((best.templateName.includes("7") || best.templateName.includes("9") || best.templateName.includes("11") || best.templateName.includes("13")) && !best.base.includes("m")) name += best.templateName.replace("maj",""); 
    if ((best.templateName.includes("7") || best.templateName.includes("9") || best.templateName.includes("11") || best.templateName.includes("13")) && !best.base.includes("maj")) name += best.templateName.replace("m",""); 
    else if (best.templateName !== "m") name += best.templateName//.replace("m",""); 
    return name;
}

function getNotesFromChord(chordName) {
    if (!chordName || chordName.trim().length === 0) return [];
    
    chordName = chordName.trim().toUpperCase();
    
    // Find the root note
    let rootNote = null;
    let chordType = "";
    
    // Check for 2-character notes (e.g., C#, D#, F#, G#, A#)
    if (chordName.length > 1 && chordName[1] === '#') {
        rootNote = chordName.substring(0, 2);
        chordType = chordName.substring(2);
    } else if (chordName.length > 1 && chordName[1] === 'B') {
        rootNote = chordName.substring(0, 2);
        chordType = chordName.substring(2);
    } else {
        rootNote = chordName[0];
        chordType = chordName.substring(1);
    }
    
    // Validate root note
    if (!NOTE_NAMES.includes(rootNote)) {
        return [];
    }
    
    const rootIndex = NOTE_NAMES.indexOf(rootNote);
    
    // Determine intervals based on chord type
    let intervals = [];
    
    // Remove "MAJ" from chordType for easier matching
    const normalizedType = chordType.replace(/MAJ/g, "");
    
    // Major triads
    if (chordType === "" || chordType === "MAJ") {
        intervals = [0, 4, 7];
    }
    // Major 7
    else if (chordType === "MAJ7") {
        intervals = [0, 4, 7, 11];
    }
    // Major 9
    else if (chordType === "MAJ9") {
        intervals = [0, 4, 7, 11, 2];
    }
    // Major 13
    else if (chordType === "MAJ13") {
        intervals = [0, 4, 7, 11, 2, 9];
    }
    // Minor
    else if (chordType === "M" || chordType === "MIN") {
        intervals = [0, 3, 7];
    }
    // Minor 7
    else if (chordType === "M7" || chordType === "MIN7") {
        intervals = [0, 3, 7, 10];
    }
    // Minor 9
    else if (chordType === "M9" || chordType === "MIN9") {
        intervals = [0, 3, 7, 10, 2];
    }
    // Minor 11
    else if (chordType === "M11" || chordType === "MIN11") {
        intervals = [0, 3, 7, 10, 2, 5];
    }
    // Minor 13
    else if (chordType === "M13" || chordType === "MIN13") {
        intervals = [0, 3, 7, 10, 2, 5, 9];
    }
    // Dominant 7
    else if (chordType === "7") {
        intervals = [0, 4, 7, 10];
    }
    // Dominant 9
    else if (chordType === "9") {
        intervals = [0, 4, 7, 10, 2];
    }
    // Dominant 11
    else if (chordType === "11") {
        intervals = [0, 4, 7, 10, 2, 5];
    }
    // Dominant 13
    else if (chordType === "13") {
        intervals = [0, 4, 7, 10, 2, 5, 9];
    }
    // Suspended 2
    else if (chordType === "SUS2") {
        intervals = [0, 2, 7];
    }
    // Suspended 4
    else if (chordType === "SUS4") {
        intervals = [0, 5, 7];
    }
    else {
        // Default to major if chord type not recognized
        intervals = [0, 4, 7];
    }
    
    // Convert intervals to actual notes
    const notes = intervals.map(interval => {
        const noteIndex = (rootIndex + interval) % 12;
        return NOTE_NAMES[noteIndex];
    });
    
    return notes;
}