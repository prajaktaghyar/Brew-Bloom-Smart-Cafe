const BUTTON_TO_CATEGORY = {
  WAITER: 'waiter',
  BILL: 'bill',
  MANAGER: 'manager',
  FOOD: 'food',
  WATER: 'water',
  CUTLERY: 'cutlery',
};

/**
 * Stateful parser for ESP32 serial lines.
 * Supports:
 * 1) Polling output: "WAITER: 1 | BILL: 0 | MANAGER: 1 | FOOD: 1" (active-low INPUT_PULLUP)
 * 2) Event output:   "EVENT:T1:waiter" or "PRESS:waiter"
 * 3) JSON lines:     {"table":"T1","category":"waiter"}
 */
export function createSerialLineParser({ defaultTable = 'T1' } = {}) {
  const prevState = {
    WAITER: 1,
    BILL: 1,
    MANAGER: 1,
    FOOD: 1,
    WATER: 1,
    CUTLERY: 1,
  };
  let currentDefaultTable = defaultTable;

  function setDefaultTable(table) {
    if (table) currentDefaultTable = table;
  }

  function reset() {
    for (const key of Object.keys(prevState)) {
      prevState[key] = 1;
    }
  }

  function parseLine(rawLine) {
    const line = String(rawLine || '').trim();
    if (!line) return [];

    // Format 3: JSON line
    if (line.startsWith('{')) {
      try {
        const obj = JSON.parse(line);
        const cat = String(obj.category || obj.button || obj.type || '').trim().toLowerCase();
        if (cat) {
          return [{ table: obj.table || obj.tableId || currentDefaultTable, category: cat, rawLine: line }];
        }
      } catch {
        // Ignore malformed JSON log lines
      }
      return [];
    }

    // Format 2: EVENT:<table?>:<category> or PRESS:<category>
    const eventMatch = line.match(/^(?:EVENT|PRESS)\s*:\s*(?:(T?\d{1,2})\s*:\s*)?([A-Za-z]+)$/i);
    if (eventMatch) {
      const tablePart = eventMatch[1]
        ? (/^\d+$/.test(eventMatch[1]) ? `T${Number(eventMatch[1])}` : eventMatch[1].toUpperCase())
        : currentDefaultTable;
      const category = eventMatch[2].toLowerCase();
      return [{ table: tablePart, category, rawLine: line }];
    }

    // Optional inline table override: "TABLE: T4 | WAITER: 0 | ..."
    let lineTable = currentDefaultTable;
    const tableMatch = line.match(/\bTABLE\s*:\s*(T?\d{1,2})\b/i);
    if (tableMatch) {
      const raw = tableMatch[1].toUpperCase();
      lineTable = /^\d+$/.test(raw) ? `T${Number(raw)}` : raw;
    }

    // Format 1: Active-low INPUT_PULLUP state line "WAITER: 1 | BILL: 1 | MANAGER: 1 | FOOD: 1"
    const events = [];
    const pairRegex = /\b(WAITER|BILL|MANAGER|FOOD|WATER|CUTLERY)\s*:\s*([01])\b/gi;
    let match;
    while ((match = pairRegex.exec(line)) !== null) {
      const btn = match[1].toUpperCase();
      const val = Number(match[2]);
      const prev = prevState[btn];
      if (prev === 1 && val === 0) {
        events.push({
          table: lineTable,
          category: BUTTON_TO_CATEGORY[btn],
          button: btn,
          rawLine: line,
        });
      }
      prevState[btn] = val;
    }

    return events;
  }

  return { parseLine, setDefaultTable, reset };
}
