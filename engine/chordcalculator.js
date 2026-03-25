
const CHORDS = {
    minor: [0, 3, 7],
    major: [0, 4, 7],
}

const ADDITONALS = {
  "check": 4,
  "type": "has",
  "then": {
    "check": 11,
    "type": "has",
    "then": { "result": "maj7" },
    "else": {
      "check": 10,
      "type": "has",
      "then": {
        "check": 2,
        "type": "has",
        "then": {
          "check": 5,
          "type": "has",
          "then": {
            "check": 9,
            "type": "has",
            "then": { "result": "13" },
            "else": { "result": "11" }
          },
          "else": { "result": "9" }
        },
        "else": { "result": "7" }
      },
      "else": {
        "check": 9,
        "type": "has",
        "then": { "result": "6" },
        "else": {
          "check": 2,
          "type": "has",
          "then": { "result": "add9" },
          "else": { "result": "major" }
        }
      }
    }
  },
  "else": {
    "check": 3,
    "type": "has",
    "then": {
      "check": 11,
      "type": "has",
      "then": { "result": "m(maj7)" },
      "else": {
        "check": 10,
        "type": "has",
        "then": {
          "check": 2,
          "type": "has",
          "then": {
            "check": 5,
            "type": "has",
            "then": {
              "check": 9,
              "type": "has",
              "then": { "result": "m13" },
              "else": { "result": "m11" }
            },
            "else": { "result": "m9" }
          },
          "else": { "result": "m7" }
        },
        "else": {
          "check": 9,
          "type": "has",
          "then": { "result": "m6" },
          "else": {
            "check": 2,
            "type": "has",
            "then": { "result": "m(add9)" },
            "else": { "result": "minor" }
          }
        }
      }
    },
    "else": {
      "check": 2,
      "type": "has",
      "then": { "result": "sus2" },
      "else": {
        "check": 5,
        "type": "has",
        "then": { "result": "sus4" },
        "else": { "result": "unknown" }
      }
    }
  }
}

function calculateIntervals(notes) {
    console.log(notes)
    let uniqeNotes = Array.from(new Set(notes)).map((note) => ({note :note, number: NOTE_NAMES.indexOf(note)}))
    console.log(uniqeNotes)
    const notesIntervals = []
    for(let note of uniqeNotes) {
        const intervals = []
        for(let n of uniqeNotes) {
            let diff = n.number - note.number 
            if(diff < 0) {
                diff += 12
            }
            intervals.push(diff)
        }
        notesIntervals.push({note: note, intervals: intervals.sort((a, b) => a - b)})
    }
    console.log(notesIntervals)
    findChord(notesIntervals)
    return notesIntervals
}

function matchTriad(pattern, intervals) {
    let hits = 0;

    for (let p of pattern) {
        if (intervals.includes(p)) hits++;
    }

    return hits / pattern.length;
}

function traverseTree(node, intervals) {
    if (node.result) return node.result;

    const hasInterval = intervals.includes(node.check);

    if (hasInterval) {
        return traverseTree(node.then, intervals);
    } else {
        return traverseTree(node.else, intervals);
    }
}

function getAllowedIntervals(baseType, additionals) {
    const base = baseType === "major"
        ? [0,4,7]
        : [0,3,7];

    const extras = [];

    if (additionals.includes("7")) extras.push(10);
    if (additionals.includes("maj7")) extras.push(11);
    if (additionals.includes("9")) extras.push(2);
    if (additionals.includes("11")) extras.push(5);
    if (additionals.includes("13")) extras.push(9);

    return [...base, ...extras];
}

function score(intervals, baseType, additionals) {
    let score = 0;

    if (intervals.includes(3) || intervals.includes(4)) score += 3;

    if (intervals.includes(10) || intervals.includes(11)) score += 3;

    if (intervals.includes(2)) score += 2; // 9
    if (intervals.includes(5)) score += 2; // 11
    if (intervals.includes(9)) score += 1; // 13

    const allowed = getAllowedIntervals(baseType, additionals);
    for (let i of intervals) {
        if (!allowed.includes(i)) {
            score -= 1.5;
        }
    }

    if (additionals.includes("13")) score += 3;
    else if (additionals.includes("11")) score += 2;
    else if (additionals.includes("9")) score += 1;

    return score;
}

function findChord(allIntervals) {
    const candidates = [];

    for (const noteData of allIntervals) {
        const intervals = noteData.intervals;
        const root = noteData.note.note;

        // 1. typ bazowy (major/minor)
        let baseType = null;

        for (const [type, pattern] of Object.entries(CHORDS)) {
            const ratio = matchTriad(pattern, intervals);

            if (ratio >= 0.66) {
                baseType = type;
            }
            // if (pattern.every(i => intervals.includes(i))) {
            //     baseType = type;
            //     break;
            // }
        }

        if (!baseType) continue;

        // 2. rozszerzenia (Twoje drzewo)
        const additionals = traverseTree(ADDITONALS, intervals);

        // 3. score
        const s = score(intervals, baseType, additionals);

        candidates.push({
            root,
            baseType,
            additionals,
            score: s,
            intervals
        });
    }

    if (candidates.length === 0) return null;

    // 4. wybierz najlepszy
    candidates.sort((a, b) => b.score - a.score);

    console.log("CANDIDATES:", candidates);

    const best = candidates[0];

    console.log("BEST:", best.root, best.baseType, best.additionals);

    return best;
}