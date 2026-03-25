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
    let alteredChordCandidate = null;

    for (const noteData of allIntervals) {
        const intervals = Array.from(normalizeIntervals(noteData.intervals));
        const root = noteData.note.note;

        const base = detectBase(intervals);
        if (!base) continue;

        const templateName = matchChordTemplate(intervals, base);
        
        // Check if template is a perfect match (all template notes are in intervals)
        let isPerfectMatch = false;
        if (templateName) {
            const templates = CHORD_TEMPLATES[base];
            const pattern = templates[templateName];
            if (pattern) {
                // Perfect match if all pattern notes are present and no extra notes
                isPerfectMatch = pattern.every(i => intervals.includes(i)) && 
                                 pattern.length === intervals.length;
            }
        }

        // If perfect match, add to candidates with high priority
        if (isPerfectMatch && templateName) {
            candidates.push({
                root,
                base,
                templateName,
                intervals,
                score: scoreChord(intervals, base, []),
                isPerfect: true
            });
        } else if (!isPerfectMatch && templateName) {
            // If not a perfect match but has a template, add it as a fallback
            candidates.push({
                root,
                base,
                templateName,
                intervals,
                score: scoreChord(intervals, base, []),
                isPerfect: false
            });
        } else if (!isPerfectMatch && !templateName) {
            // If no template match, try altered chord detection
            const alteredChord = detectAlteredChord(intervals, base, root);
            if (alteredChord) {
                // Save as fallback but don't return yet
                alteredChordCandidate = alteredChord;
            }
        }
    }

    // If we found perfect or template matches, use them
    if (candidates.length > 0) {
        // Sort by isPerfect first (true = higher priority), then by score
        candidates.sort((a, b) => {
            if (a.isPerfect !== b.isPerfect) {
                return b.isPerfect - a.isPerfect;
            }
            return b.score - a.score;
        });
        
        const best = candidates[0];

        let name = best.root;
        if (best.base === "minor") name += "m";
        if ((best.templateName.includes("7") || best.templateName.includes("9") || best.templateName.includes("11") || best.templateName.includes("13")) && !best.base.includes("m")) name += best.templateName.replace("maj",""); 
        if ((best.templateName.includes("7") || best.templateName.includes("9") || best.templateName.includes("11") || best.templateName.includes("13")) && !best.base.includes("maj")) name += best.templateName.replace("m",""); 
        else if (best.templateName !== "m") name += best.templateName//.replace("m",""); 
        return name;
    }

    // If no perfect matches, use the altered chord if we found one
    if (alteredChordCandidate) {
        return alteredChordCandidate;
    }

    return null;
}

function detectAlteredChord(intervals, base, root) {
    // Get all available templates for this base
    const templates = CHORD_TEMPLATES[base];
    let bestTemplateMatch = null;
    let bestMatchCount = 0;
    let bestTemplateName = null;
    let unaccountedIntervals = [];

    // Try to find the best matching template and identify alterations
    for (let [name, pattern] of Object.entries(templates)) {
        const matches = pattern.filter(i => intervals.includes(i));
        const unmatched = intervals.filter(i => !pattern.includes(i));
        
        if (matches.length > bestMatchCount) {
            bestMatchCount = matches.length;
            bestTemplateMatch = pattern;
            bestTemplateName = name;
            unaccountedIntervals = unmatched;
        }
    }

    if (bestMatchCount < 3) return null; // Need at least root, 3rd, 5th

    // Check if unaccounted intervals are alterations of expected notes
    const alterations = [];
    
    for (const unmatched of unaccountedIntervals) {
        // Map unmatched intervals to alterations
        if (unmatched === 6) {
            // 6 is #11 (5 + 1) or b5 (7 - 1)
            if (!intervals.includes(5)) alterations.push("#11");
            else alterations.push("#5");
        }
        else if (unmatched === 8) {
            // 8 is #5 (7 + 1) or b6
            if (!intervals.includes(7)) alterations.push("#5");
            else alterations.push("b6");
        }
        else if (unmatched === 1) alterations.push("b9");
        else if (unmatched === 3 && !intervals.includes(4)) alterations.push("b3");
    }

    // Format the chord name with alterations  
    let name = root;
    
    if (base === "minor") {
        name += "m";
    }
    
    if (bestTemplateName) {
        // Add the base chord extension
        if (bestTemplateName === "maj7") {
            name += "maj7";
        } else if (bestTemplateName === "m7") {
            name += "m7";
        } else if (bestTemplateName === "m9") {
            name += "m9";
        } else if (bestTemplateName === "m11") {
            name += "m11";
        } else if (bestTemplateName === "m13") {
            name += "m13";
        } else if (bestTemplateName === "7") {
            name += "7";
        } else if (bestTemplateName === "9") {
            name += "9";
        } else if (bestTemplateName === "11") {
            name += "11";
        } else if (bestTemplateName === "13") {
            name += "13";
        } else if (bestTemplateName === "maj9") {
            name += "maj9";
        } else if (bestTemplateName === "maj13") {
            name += "maj13";
        } else if (bestTemplateName !== "maj" && base !== "minor") {
            // For anything else in major
            if (!name.includes("m")) {
                name += bestTemplateName;
            }
        }
    }
    
    // Add alterations
    if (alterations.length > 0) {
        for (const alt of alterations) {
            name += alt;
        }
    }

    return name.length > root.length ? name : null; // Return null if no alterations were added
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