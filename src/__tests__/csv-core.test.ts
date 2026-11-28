/**
 * @file csv.test.ts
 * @description CSV primitives: quoting, line endings, BOM and round-trip.
 */

import { describe, it, expect } from 'vitest';
import { parseCSV, serializeCSV } from '../core/io/csv';

describe('CSV core', () => {
    it('parses quoted cells with commas, newlines and doubled quotes', () => {
        const rows = parseCSV('a,"b,c","line1\nline2","say ""hi"""\r\n1,2,3,4');
        expect(rows).toEqual([
            ['a', 'b,c', 'line1\nline2', 'say "hi"'],
            ['1', '2', '3', '4'],
        ]);
    });

    it('serializes with escaping and a UTF-8 BOM', () => {
        const csv = serializeCSV(['name', 'note'], [['Иван', 'a,b'], ['Пётр', 'say "hi"']]);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('"a,b"');
        expect(csv).toContain('"say ""hi"""');
    });

    it('round-trips its own output', () => {
        const headers = ['a', 'b'];
        const rows = [['x,y', 'z'], ['q', 'line\nbreak']];
        const parsed = parseCSV(serializeCSV(headers, rows));
        expect(parsed).toEqual([headers, ...rows]);
    });
});
