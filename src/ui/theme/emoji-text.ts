/**
 * @file emoji-text.ts
 * @description Splits trusted help/dictionary HTML that starts with an emoji into
 * an icon slot and a text column, so the text hangs from one left edge and wraps
 * under itself. Twemoji later turns the raw emoji character into the local image.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

export interface HelpRow {
    emoji: string;
    html: string;
}

export interface EmojiLead {
    emoji: string;
    text: string;
}

const LEADING_EMOJI = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u;

/** Splits "🧩 Название" into the leading emoji and the rest of the string. */
export function splitLeadingEmoji(value: string): EmojiLead {
    const match = LEADING_EMOJI.exec(value);
    if (!match) return { emoji: '', text: value };
    return { emoji: match[1], text: value.slice(match[0].length) };
}

/** Splits `<br>`-separated dictionary help into one row per emoji-led sentence. */
export function splitHelpRows(html: string): HelpRow[] {
    return html
        .split(/<br\s*\/?>/i)
        .map((row) => row.trim())
        .filter((row) => row.length > 0)
        .map((row) => {
            const { emoji, text } = splitLeadingEmoji(row);
            return { emoji, html: text };
        });
}
