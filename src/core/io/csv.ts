/**
 * @file csv.ts
 * @description RFC 4180 parser and serializer shared by the application and the
 * dashboard. Pure functions, no browser APIs.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** Parses raw CSV into trimmed rows. Handles CRLF, embedded newlines and doubled quotes. */
export function parseCSV(text: string): string[][] {
    const result: string[][] = [];
    let row: string[] = [''];
    let inQuotes = false;

    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        const next = text[index + 1];

        if (char === '"') {
            if (inQuotes && next === '"') {
                row[row.length - 1] += '"';
                index++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            row.push('');
        } else if ((char === '\r' || char === '\n') && !inQuotes) {
            if (char === '\r' && next === '\n') index++;
            if (row.length > 1 || row[0] !== '') result.push(row.map((cell) => cell.trim()));
            row = [''];
        } else {
            row[row.length - 1] += char;
        }
    }

    if (row.length > 1 || row[0] !== '') result.push(row.map((cell) => cell.trim()));
    return result;
}

/** Serializes rows with Excel-friendly UTF-8 BOM and standard escaping. */
export function serializeCSV(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
    const escape = (value: unknown): string => {
        const text = value === null || value === undefined ? '' : String(value);
        if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
            return `"${text.replace(/"/g, '""')}"`;
        }
        return text;
    };

    const lines = [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))];
    return '\uFEFF' + lines.join('\n');
}
