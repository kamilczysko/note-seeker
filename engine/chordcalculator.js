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
        const rootIndex = NOTE_NAMES.indexOf(root);

        const base = detectBase(intervals);
        if (!base) continue;

        // Try to detect the chord with alterations first
        const detectedChord = detectChordWithAlterations(intervals, base, root, rootIndex);
        if (detectedChord) {
            candidates.push(detectedChord);
        }
    }

    // If we found candidates, sort them by quality score
    if (candidates.length > 0) {
        // Sort deterministically so ambiguous pitch sets map to a stable name.
        candidates.sort((a, b) => {
            // 1) Prefer perfect template matches
            if (a.isPerfect !== b.isPerfect) {
                return a.isPerfect ? -1 : 1; // perfect first
            }

            // 2) Prefer interpretations that explicitly require alterations
            // This keeps cases like Dm11#5 <-> (D,F,C,E,G,A#) consistent.
            if (a.alterationCount !== b.alterationCount) {
                return b.alterationCount - a.alterationCount; // higher = better
            }

            // 3) Prefer chords that fit the detected pitch set more "cleanly" (fewer extras)
            if (a.cleanliness !== b.cleanliness) {
                return b.cleanliness - a.cleanliness; // higher cleanliness = better
            }

            // 4) Prefer template match: which chord "structure" best explains the notes
            if (a.templateMatchPercent !== b.templateMatchPercent) {
                return b.templateMatchPercent - a.templateMatchPercent; // higher coverage = better
            }

            // 5) Final deterministic tiebreaker: lower root index
            if (a.rootIndex !== b.rootIndex) {
                return a.rootIndex - b.rootIndex;
            }

            // 6) Absolute last tie-breaker: lexical chord name
            return String(a.name).localeCompare(String(b.name));
        });
        
        return candidates[0].name;
    }

    return null;
}

function detectChordWithAlterations(intervals, base, root, rootIndex) {
    const templates = CHORD_TEMPLATES[base];
    let bestMatch = null;
    let bestMatchCount = 0;
    let bestTemplateName = null;
    let unaccountedIntervals = [];

    // Find the best matching template
    for (let [name, pattern] of Object.entries(templates)) {
        const matches = pattern.filter(i => intervals.includes(i));
        const unmatched = intervals.filter(i => !pattern.includes(i));
        
        if (matches.length > bestMatchCount) {
            bestMatchCount = matches.length;
            bestMatch = pattern;
            bestTemplateName = name;
            unaccountedIntervals = unmatched;
        }
    }

    // Need at least root, 3rd, 5th (3 notes minimum)
    if (bestMatchCount < 3) return null;

    // Check if it's a perfect match
    const isPerfect = bestMatch.every(i => intervals.includes(i)) && 
                      bestMatch.length === intervals.length;

    // Calculate template match percentage (how many of the template notes are in our intervals)
    const templateMatchPercent = bestMatchCount / bestMatch.length;
    
    // Calculate cleanliness score: penalize extra unmatched notes
    // (Gm11 with 0 extra has higher score than Csus2 with 3 extra)
    const cleanliness = 1 - (unaccountedIntervals.length / intervals.length);

    // Calculate root commonality: how "expected" is this root for the detected chord base?
    // Root (0), 3rd (3 or 4), and 5th (7) are most common - score them highly
    let rootCommonality = 0;
    if (intervals.includes(0)) rootCommonality += 2; // Root is most important
    if (intervals.includes(3) || intervals.includes(4)) rootCommonality += 1; // 3rd
    if (intervals.includes(7)) rootCommonality += 1; // 5th
    rootCommonality = rootCommonality > 0 ? 1 : 0; // Normalize to 0 or 1

    // Identify alterations
    const alterations = [];
    for (const unmatched of unaccountedIntervals) {
        const alt = identifyAlteration(unmatched, intervals);
        if (alt) alterations.push(alt);
    }

    // Format the chord name
    let name = root;
    if (base === "minor") name += "m";

    // Add template extension
    if (bestTemplateName !== "m") {
        if (base === "major") {
            if (bestTemplateName === "maj7") name += "maj7";
            else if (bestTemplateName === "maj9") name += "maj9";
            else if (bestTemplateName === "maj13") name += "maj13";
            else if (bestTemplateName !== "maj") name += bestTemplateName;
        } else if (base === "minor") {
            if (bestTemplateName.startsWith("m")) name += bestTemplateName.substring(1); // Skip the "m"
            else name += bestTemplateName;
        } else if (base === "sus") {
            name += bestTemplateName;
        }
    }

    // Add alterations
    for (const alt of alterations) {
        name += alt;
    }

    return {
        name,
        root,
        rootIndex,
        base,
        isPerfect,
        alterationCount: alterations.length,
        templateMatchPercent,
        cleanliness,
        rootCommonality,
        score: scoreChord(intervals, base, alterations)
    };
}

function identifyAlteration(interval, allIntervals) {
    // Map unmatched intervals to alterations
    if (interval === 1) return "b9";
    if (interval === 3 && !allIntervals.includes(4)) return "b3";
    if (interval === 6) {
        // 6 could be b5 or #11
        if (!allIntervals.includes(5) && !allIntervals.includes(7)) return "b5";
        if (allIntervals.includes(5) && !allIntervals.includes(7)) return "#11";
        if (!allIntervals.includes(5) && allIntervals.includes(7)) return "#5";
        return "#5";
    }
    if (interval === 8) return "#5";
    if (interval === 9 && !allIntervals.includes(10) && !allIntervals.includes(11)) return "b6";
    
    return null;
}

function getNotesFromChord(chordName) {
    if (!chordName || chordName.trim().length === 0) return [];
    
    chordName = chordName.trim().toUpperCase();
    
    // Map flats to sharps
    const flatToSharp = {
        'CB': 'B',
        'DB': 'C#',
        'EB': 'D#',
        'FB': 'E',
        'GB': 'F#',
        'AB': 'G#',
        'BB': 'A#'
    };
    
    // Find the root note
    let rootNote = null;
    let chordType = "";
    
    // Check for 2-character notes (e.g., C#, Bb, Db, etc.)
    if (chordName.length > 1 && (chordName[1] === '#' || chordName[1] === 'B')) {
        rootNote = chordName.substring(0, 2);
        chordType = chordName.substring(2);
    } else {
        rootNote = chordName[0];
        chordType = chordName.substring(1);
    }
    
    // Convert flats to sharps
    if (flatToSharp[rootNote]) {
        rootNote = flatToSharp[rootNote];
    }
    
    // Validate root note
    if (!NOTE_NAMES.includes(rootNote)) {
        return [];
    }
    
    const rootIndex = NOTE_NAMES.indexOf(rootNote);
    
    // Parse alterations/adds from the chord type
    let alterations = [];
    const addMatch = chordType.match(/ADD(\d+)/);
    if (addMatch) {
        // Handle add chords (e.g., Cadd9, Cadd11)
    }
    
    // Extract alterations like b5, #5, b9, #9, b11, #11, b13, #13
    const altMatches = chordType.match(/[B#]\d+/g);
    if (altMatches) {
        altMatches.forEach(alt => {
            alterations.push(alt);
            chordType = chordType.replace(alt, "");
        });
    }
    
    // Determine intervals based on chord type
    let intervals = [];
    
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
    // Add chords
    else if (chordType.includes("ADD9")) {
        intervals = [0, 4, 7, 2];
    }
    else if (chordType.includes("ADD11")) {
        intervals = [0, 4, 7, 5];
    }
    else if (chordType.includes("ADD13")) {
        intervals = [0, 4, 7, 9];
    }
    else if (chordType.includes("MADD9")) {
        intervals = [0, 3, 7, 2];
    }
    else if (chordType.includes("MADD11")) {
        intervals = [0, 3, 7, 5];
    }
    else if (chordType.includes("MADD13")) {
        intervals = [0, 3, 7, 9];
    }
    else {
        // Default to major if chord type not recognized
        intervals = [0, 4, 7];
    }
    
    // Apply alterations
    if (alterations.length > 0) {
        alterations.forEach(alt => {
            const symbol = alt[0]; // 'B' or '#'
            const degree = parseInt(alt.substring(1)); // Get the full number (5, 9, 11, 13)
            
            // Map degree to base interval
            let baseInterval = 0;
            if (degree === 5) baseInterval = 7;
            else if (degree === 9) baseInterval = 2;
            else if (degree === 11) baseInterval = 5;
            else if (degree === 13) baseInterval = 9;
            
            // Find and remove the original interval
            const index = intervals.indexOf(baseInterval);
            if (index !== -1) {
                intervals.splice(index, 1);
            }
            
            // Add the altered interval
            if (symbol === 'B') baseInterval -= 1;
            else if (symbol === '#') baseInterval += 1;
            
            intervals.push(baseInterval);
        });
    }
    
    // Convert intervals to actual notes
    const notes = intervals.map(interval => {
        let noteIndex = (rootIndex + interval) % 12;
        if (noteIndex < 0) noteIndex += 12;
        return NOTE_NAMES[noteIndex];
    });
    
    return notes;
}