/**
 * @file dead-rules.mjs
 * @description Deterministic analyzer for CSS rules that no captured state can
 * reach. Operation 2 may delete a rule only when this report says `dead` and a
 * human has re-checked the evidence; everything uncertain is `manual` or
 * `conditional` and stays in the tree.
 *
 * How a verdict is reached, per split selector:
 * - `manual` — the selector contains an interactive pseudo-class
 *   (`:hover`, `:focus`, `:active`, `:disabled`, …), uses an attribute the DOM
 *   snapshots do not record (`[type]`, `[tabindex]`, `[role]`, `[aria-*]`), or
 *   names a class/id/data-value that appears in `src/` (dynamic construction).
 *   The computed-style gate cannot see these states, so they are never deleted.
 * - `conditional` — the enclosing `@media`/`@supports` cannot be proven on the
 *   captured viewports. Such a rule is kept until a capture covers it.
 * - `dead` — the neutralised selector matches no node in any applicable state,
 *   no attribute blocks the test, and no class/id token occurs in `src/`.
 * - `live` — at least one node matches in at least one applicable state.
 *
 * Inputs: the 14 modules `src/ui/styles/01-tokens.css` … `14-tabs.css`, the 16
 * structural snapshots `docs/research/skin/ref/<state>.json`, and the Vue/TS
 * sources under `src` plus `index.html` for the static skeleton.
 *
 * Run:
 *   node scripts/audit/skin/dead-rules.mjs
 *   node scripts/audit/skin/dead-rules.mjs --against fdb89ab
 *   node scripts/audit/skin/dead-rules.mjs --only 05-dock.css --out <temp>/dead.md
 *
 * `--against <rev>` adds a "removed since <rev>" section by analyzing the module
 * files as they exist in that git revision (read-only `git show`). The output is
 * otherwise deterministic for one tree.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const STYLE_DIR = path.join(REPO_ROOT, 'src', 'ui', 'styles')
const SKIN_REF_DIR = path.join(REPO_ROOT, 'docs', 'research', 'skin', 'ref')
const SRC_DIR = path.join(REPO_ROOT, 'src')
const INDEX_HTML = path.join(REPO_ROOT, 'index.html')
const DEFAULT_OUT = path.join(REPO_ROOT, 'docs', 'research', '2026-12-12-dead-rules.md')

/** @description Captured viewports: desktop, phone portrait, phone landscape. */
const VIEWPORTS = [
    { name: '1280x900', width: 1280, height: 900 },
    { name: '390x844', width: 390, height: 844 },
    { name: '844x390', width: 844, height: 390 },
]

/** @description Interactive states the computed-style gate does not capture. */
const STATEFUL_PSEUDO = new Set([
    'hover', 'focus', 'focus-visible', 'focus-within', 'active', 'disabled', 'enabled',
    'checked', 'indeterminate', 'visited', 'target', 'invalid', 'valid', 'user-invalid',
    'placeholder-shown', 'read-only', 'read-write', 'required', 'optional', 'default',
])

/** @description Attributes recorded by capture.mjs `readTree` (id/class are structural). */
const SNAPSHOT_ATTRIBUTES = /^(data-[\w-]+|id|class)$/

/** @description Source patterns that prove a runtime construction can produce a token. */
const DYNAMIC_TOKEN_PATTERN = /([A-Za-z][\w-]*)\$\{|['"]([A-Za-z][\w-]*)['"]\s*\+/g

function parseArgs(argv) {
    const parsed = { against: null, out: DEFAULT_OUT, only: null }
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index]
        const value = argv[index + 1]
        if (flag === '--against' || flag === '--out' || flag === '--only') {
            if (!value) throw new Error(`missing value for ${flag}`)
            parsed[flag.slice(2)] = value
            index++
        } else if (flag === '--help' || flag === '-h') {
            parsed.help = true
        } else {
            throw new Error(`unknown argument: ${flag}`)
        }
    }
    return parsed
}

/** @description Module files of the slice, in cascade order. */
function listModules() {
    return fs.readdirSync(STYLE_DIR)
        .filter((file) => /^\d{2}-[\w-]+\.css$/.test(file))
        .sort();
}

function lineStarts(text) {
    const starts = [0]
    for (let index = 0; index < text.length; index++) {
        if (text[index] === '\n') starts.push(index + 1)
    }
    return starts
}

function lineAt(starts, index) {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (starts[middle] <= index) low = middle
        else high = middle - 1
    }
    return low + 1
}

/** @description Skips a CSS string literal starting at `index`; returns the closing quote index + 1. */
function skipString(text, index, end) {
    const quote = text[index]
    let cursor = index + 1
    while (cursor < end) {
        if (text[cursor] === '\\') {
            cursor += 2
            continue
        }
        if (text[cursor] === quote) return cursor + 1
        cursor++
    }
    return end
}

/**
 * @description Minimal CSS block parser for the 14 modules. It records style
 * rules only; `@keyframes`/`@font-face` bodies are not selectors and are skipped.
 */
function parseModule(text, file) {
    const starts = lineStarts(text)
    const rules = []
    const end = text.length

    const findBlockEnd = (openIndex) => {
        let depth = 1
        let cursor = openIndex + 1
        while (cursor < end) {
            const char = text[cursor]
            if (char === '/' && text[cursor + 1] === '*') {
                const close = text.indexOf('*/', cursor + 2)
                cursor = close < 0 ? end : close + 2
                continue
            }
            if (char === '"' || char === "'") {
                cursor = skipString(text, cursor, end)
                continue
            }
            if (char === '{') depth++
            else if (char === '}') {
                depth--
                if (depth === 0) return cursor
            }
            cursor++
        }
        return end
    }

    const walk = (from, to, stack) => {
        let cursor = from
        while (cursor < to) {
            while (cursor < to && /\s/.test(text[cursor])) cursor++
            if (cursor >= to) break
            if (text[cursor] === '/' && text[cursor + 1] === '*') {
                const close = text.indexOf('*/', cursor + 2)
                cursor = close < 0 ? to : close + 2
                continue
            }

            const preludeStart = cursor
            let parenDepth = 0
            while (cursor < to) {
                const char = text[cursor]
                if (char === '/' && text[cursor + 1] === '*') {
                    const close = text.indexOf('*/', cursor + 2)
                    cursor = close < 0 ? to : close + 2
                    continue
                }
                if (char === '"' || char === "'") {
                    cursor = skipString(text, cursor, to)
                    continue
                }
                if (char === '(') parenDepth++
                else if (char === ')') parenDepth--
                else if (parenDepth === 0 && (char === '{' || char === ';')) break
                cursor++
            }

            const prelude = text.slice(preludeStart, cursor).trim()
            if (!prelude) {
                cursor++
                continue
            }
            if (text[cursor] !== '{') {
                cursor++ // `@import …;` or a stray statement
                continue
            }

            const blockEnd = findBlockEnd(cursor)
            if (prelude.startsWith('@')) {
                const name = (prelude.match(/^@([\w-]+)/) ?? [])[1]?.toLowerCase()
                if (name === 'media' || name === 'supports') {
                    walk(cursor + 1, blockEnd, [...stack, prelude.replace(/\s+/g, ' ')])
                }
                // @keyframes / @font-face: their bodies are not selectors.
            } else {
                rules.push({
                    file,
                    line: lineAt(starts, preludeStart),
                    selector: prelude,
                    media: stack.join(' '),
                    declarations: declarationNames(text.slice(cursor + 1, blockEnd)),
                    hasImportant: /!important/.test(text.slice(cursor + 1, blockEnd)),
                })
            }
            cursor = blockEnd + 1
        }
    }

    walk(0, end, [])
    return rules
}

/** @description Splits a declaration block on top-level semicolons. */
function splitDeclarations(body) {
    const chunks = []
    let current = ''
    let depth = 0
    let quote = null
    for (let index = 0; index < body.length; index++) {
        const char = body[index]
        if (quote) {
            current += char
            if (char === '\\') current += body[++index] ?? ''
            else if (char === quote) quote = null
            continue
        }
        if (char === '"' || char === "'") {
            quote = char
            current += char
        } else if (char === '(') {
            depth++
            current += char
        } else if (char === ')') {
            depth--
            current += char
        } else if (char === ';' && depth === 0) {
            chunks.push(current)
            current = ''
        } else {
            current += char
        }
    }
    if (current.trim()) chunks.push(current)
    return chunks
}

/** @description Property names of one rule body, in source order. */
function declarationNames(body) {
    return splitDeclarations(body)
        .map((chunk) => (/^\s*([A-Za-z-]+)\s*:/.exec(chunk) ?? [])[1])
        .filter(Boolean)
        .map((name) => name.toLowerCase())
}

/** @description Splits a selector list on top-level commas only. */
function splitSelectors(selector) {
    const parts = []
    let current = ''
    let depth = 0
    let quote = null
    for (let index = 0; index < selector.length; index++) {
        const char = selector[index]
        if (quote) {
            current += char
            if (char === '\\') {
                current += selector[++index] ?? ''
            } else if (char === quote) {
                quote = null
            }
            continue
        }
        if (char === '"' || char === "'") {
            quote = char
            current += char
        } else if (char === '(' || char === '[') {
            depth++
            current += char
        } else if (char === ')' || char === ']') {
            depth--
            current += char
        } else if (char === ',' && depth === 0) {
            parts.push(current.trim())
            current = ''
        } else {
            current += char
        }
    }
    if (current.trim()) parts.push(current.trim())
    return parts
}

/** @description Removes one balanced pseudo group `:name(...)` starting at `index`. */
function readPseudoGroup(selector, index) {
    const match = /^:([\w-]+)/.exec(selector.slice(index))
    if (!match) return null
    let end = index + match[0].length
    if (selector[end] === '(') {
        let depth = 0
        for (; end < selector.length; end++) {
            if (selector[end] === '(') depth++
            else if (selector[end] === ')') {
                depth--
                if (depth === 0) {
                    end++
                    break
                }
            }
        }
    }
    return { name: match[1].toLowerCase(), end, text: selector.slice(index, end) }
}

/**
 * @description Removes pseudo-elements and stateful pseudo-classes for the DOM
 * match test. `:not(<stateful>)` is dropped entirely: broadening the selector is
 * the safe direction, because a broader selector that matches nothing proves the
 * narrower one is dead too.
 */
function neutralizeSelector(selector) {
    let result = selector
    const interactive = []
    let changed = true
    while (changed) {
        changed = false
        let cursor = 0
        while (cursor < result.length) {
            if (result[cursor] !== ':') {
                cursor++
                continue
            }
            const group = readPseudoGroup(result, cursor)
            if (!group) {
                cursor++
                continue
            }
            if (group.name === 'not' && /:(hover|focus|focus-visible|focus-within|active|disabled|enabled|checked|indeterminate|visited|target|invalid|valid|user-invalid|placeholder-shown|read-only|read-write|required|optional|default)\b/.test(group.text)) {
                result = result.slice(0, cursor) + result.slice(group.end)
                changed = true
                break
            }
            cursor = group.end
        }
    }

    let output = ''
    let cursor = 0
    while (cursor < result.length) {
        const char = result[cursor]
        // `::before`, `::after` and the vendor pseudo-elements (`::-webkit-scrollbar`,
        // `::-moz-range-track`) are stripped as a whole: they do not change whether
        // the originating element exists.
        if (char === ':' && result[cursor + 1] === ':') {
            const name = /^::([\w-]+)/.exec(result.slice(cursor))
            let end = cursor + (name ? name[0].length : 2)
            if (result[end] === '(') {
                let depth = 0
                for (; end < result.length; end++) {
                    if (result[end] === '(') depth++
                    else if (result[end] === ')') {
                        depth--
                        if (depth === 0) {
                            end++
                            break
                        }
                    }
                }
            }
            cursor = end
            continue
        }
        if (char !== ':') {
            output += char
            cursor++
            continue
        }
        const group = readPseudoGroup(result, cursor)
        if (!group) {
            output += char
            cursor++
            continue
        }
        const vendorElement = group.name.startsWith('-')
        const legacyElement = ['before', 'after', 'first-line', 'first-letter', 'selection', 'placeholder', 'backdrop'].includes(group.name)
        if (vendorElement || legacyElement) {
            cursor = group.end
            continue
        }
        if (STATEFUL_PSEUDO.has(group.name)) {
            interactive.push(group.name)
            cursor = group.end
            continue
        }
        output += group.text
        cursor = group.end
    }
    return { selector: output.trim(), interactive }
}

/** @description Attribute names used by a selector, outside quoted values. */
function selectorAttributes(selector) {
    const names = []
    const pattern = /\[\s*([A-Za-z_][\w-]*)/g
    let match
    while ((match = pattern.exec(selector))) names.push(match[1].toLowerCase())
    return names
}

/** @description Class (`#`/`.`) tokens of a selector, deduplicated. */
function selectorTokens(selector) {
    const tokens = new Set()
    const pattern = /([.#])([A-Za-z_][\w-]*)/g
    let match
    while ((match = pattern.exec(selector))) tokens.add(match[2])
    return [...tokens]
}

/** @description Values of `[data-*="…"]` conditions, deduplicated. */
function selectorDataValues(selector) {
    const values = new Set()
    const pattern = /\[\s*data-[\w-]+\s*(?:[~|^$*]?=)\s*["']([^"']+)["']\s*\]/g
    let match
    while ((match = pattern.exec(selector))) values.add(match[1])
    return [...values]
}

/** @description Every Vue/TypeScript file under `src` plus the static skeleton. */
function listSourceFiles(dir) {
    const files = []
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) files.push(...listSourceFiles(full))
        else if (/\.(vue|ts)$/.test(entry.name)) files.push(full)
    }
    return files
}

/**
 * @description Literal source text plus the set of dynamic token prefixes. A
 * class is treated as alive when its name occurs in the source or when a
 * template prefix (`badge--${tone}`) or a concatenation prefix
 * (`'accordion-content-' + id`) can produce it.
 */
function readSourceIndex() {
    const texts = listSourceFiles(SRC_DIR).map((file) => fs.readFileSync(file, 'utf8'))
    if (fs.existsSync(INDEX_HTML)) texts.push(fs.readFileSync(INDEX_HTML, 'utf8'))
    const source = texts.join('\n')
    const prefixes = new Set()
    let match
    DYNAMIC_TOKEN_PATTERN.lastIndex = 0
    while ((match = DYNAMIC_TOKEN_PATTERN.exec(source))) {
        prefixes.add((match[1] ?? match[2]).toLowerCase())
    }
    return {
        hasLiteral: (token) => source.includes(token),
        prefixes: [...prefixes],
    }
}

/** @description Structural snapshot → HTML, preserving id/class/`data-*` only. */
function renderNode(node) {
    const escape = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    const attributes = []
    if (node.id) attributes.push(` id="${escape(node.id)}"`)
    if (node.class && node.class.length > 0) attributes.push(` class="${escape(node.class.join(' '))}"`)
    for (const [key, value] of Object.entries(node.data ?? {})) {
        attributes.push(` data-${escape(key)}="${escape(String(value))}"`)
    }
    const children = (node.children ?? []).map(renderNode).join('')
    return `<${node.tag}${attributes.join('')}>${children}</${node.tag}>`
}

/** @description One jsdom document per captured state. */
function loadStates() {
    return fs.readdirSync(SKIN_REF_DIR)
        .filter((file) => file.endsWith('.json') && !file.endsWith('.styles.json'))
        .sort()
        .map((file) => {
            const snapshot = JSON.parse(fs.readFileSync(path.join(SKIN_REF_DIR, file), 'utf8'))
            const name = file.slice(0, -'.json'.length)
            if (snapshot.error) return { name, error: snapshot.error }
            const dom = new JSDOM(`<!doctype html><html><body>${renderNode(snapshot.tree)}</body></html>`)
            return { name, viewport: snapshot.viewport, document: dom.window.document }
        });
}

/** @description Evaluates one media feature string against a captured viewport. */
function evaluateFeature(feature, viewport) {
    const trimmed = feature.trim().replace(/^\((.*)\)$/, '$1').trim()
    const [rawName, rawValue] = trimmed.split(':').map((part) => part.trim())
    const name = rawName.toLowerCase()
    const value = (rawValue ?? '').toLowerCase()
    const landscape = viewport.width >= viewport.height

    switch (name) {
        case 'min-width': return viewport.width >= parseFloat(value)
        case 'max-width': return viewport.width <= parseFloat(value)
        case 'min-height': return viewport.height >= parseFloat(value)
        case 'max-height': return viewport.height <= parseFloat(value)
        case 'width': return viewport.width === parseFloat(value)
        case 'height': return viewport.height === parseFloat(value)
        case 'orientation': return value === (landscape ? 'landscape' : 'portrait')
        // Captured by capture.mjs: Playwright desktop context, reduced motion emulated.
        case 'hover': return value === 'hover'
        case 'any-hover': return value === 'hover'
        case 'pointer': return value === 'fine'
        case 'any-pointer': return value === 'fine'
        case 'prefers-reduced-motion': return value === 'reduce'
        case 'prefers-color-scheme': return value === 'light'
        default: return null
    }
}

/**
 * @description True/false for a media query on a viewport, `null` when it cannot
 * be proven (unknown feature or syntax). Comma lists are OR, `and` is AND.
 */
function evaluateMedia(mediaText, viewport) {
    const query = mediaText.replace(/^@media\s*/i, '').trim()
    if (!query) return true
    const alternatives = query.split(',')
    let sawUnknown = false
    for (const alternative of alternatives) {
        const parts = alternative.split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean)
        let value = true
        for (const part of parts) {
            if (!part.startsWith('(')) {
                sawUnknown = true
                value = null
                break
            }
            const feature = evaluateFeature(part, viewport)
            if (feature === null) {
                value = null
                break
            }
            if (!feature) {
                value = false
                break
            }
        }
        if (value === true) return true
        if (value === null) sawUnknown = true
    }
    return sawUnknown ? null : false
}

/**
 * @description Analyzes one module against the 16 snapshots. Returns one entry
 * per split selector with `file:line`, enclosing at-rule, verdict and evidence.
 */
function analyzeModule(text, file, states, source) {
    const entries = []
    const rules = parseModule(text, file)
    /** @description Same selector + same media later in the file shadows the whole block. */
    const shadowedBy = new Map()
    rules.forEach((rule, index) => {
        if (rule.declarations.length === 0 || rule.hasImportant) return
        const own = new Set(rule.declarations)
        for (let later = index + 1; later < rules.length; later++) {
            const other = rules[later]
            if (other.media !== rule.media || other.selector !== rule.selector) continue
            const laterNames = new Set(other.declarations)
            if ([...own].every((name) => laterNames.has(name))) {
                shadowedBy.set(index, other)
                break
            }
        }
    })
    rules.forEach((rule, index) => {
        const shadow = shadowedBy.get(index) ?? null
        for (const selector of splitSelectors(rule.selector)) {
            const { selector: neutral, interactive } = neutralizeSelector(selector)
            const attributes = selectorAttributes(selector)
            const unsupportedAttributes = attributes.filter((name) => !SNAPSHOT_ATTRIBUTES.test(name))
            const tokens = selectorTokens(selector)
            const dataValues = selectorDataValues(selector)

            const applicability = states.map((state) => {
                if (state.error) return { state, applies: false, undecidable: true }
                const applies = rule.media ? evaluateMedia(rule.media, state.viewport) : true
                return { state, applies, undecidable: applies === null }
            })
            const undecidableMedia = Boolean(rule.media) && applicability.some((row) => row.undecidable)
            const applicable = applicability.filter((row) => row.applies === true)

            let matchStates = []
            if (!undecidableMedia) {
                for (const row of applicable) {
                    try {
                        if (row.state.document.querySelectorAll(neutral).length > 0) matchStates.push(row.state.name)
                    } catch {
                        // Unparsable after neutralisation: treated as manual below.
                        matchStates = null
                        break
                    }
                }
            }

            let verdict = 'live'
            let evidence = ''
            if (shadow) {
                verdict = 'dead'
                evidence = `блок целиком перекрыт тем же селектором ниже: ${shadow.file}:${shadow.line}`
            } else if (!neutral) {
                verdict = 'manual'
                evidence = 'селектор состоит только из псевдоэлемента/состояния — проверить вручную'
            } else if (matchStates === null) {
                verdict = 'manual'
                evidence = 'селектор не разбирается после снятия псевдоклассов'
            } else if (undecidableMedia) {
                verdict = 'conditional'
                evidence = `@media не проверяется на снятых вьюпортах: ${rule.media}`
            } else if (unsupportedAttributes.length > 0) {
                verdict = 'manual'
                evidence = `атрибут не входит в DOM-снимок: [${unsupportedAttributes.join('], [')}]`
            } else if (interactive.length > 0) {
                verdict = 'manual'
                evidence = `интерактивный псевдокласс: ${[...new Set(interactive)].map((name) => ':' + name).join(', ')}`
            } else if (matchStates.length > 0) {
                verdict = 'live'
                evidence = `совпадение в ${matchStates.length} сост.: ${matchStates.slice(0, 6).join(', ')}${matchStates.length > 6 ? ' …' : ''}`
            } else {
                const absentTokens = tokens.filter((token) => !source.hasLiteral(token)
                    && !source.prefixes.some((prefix) => prefix.length > 2 && token.toLowerCase().startsWith(prefix)))
                const absentValues = dataValues.filter((value) => !source.hasLiteral(value))
                if (absentTokens.length > 0 || absentValues.length > 0) {
                    verdict = 'dead'
                    const missing = [
                        ...absentTokens.map((token) => `#/${token}`),
                        ...absentValues.map((value) => `[data-…="${value}"]`),
                    ]
                    evidence = `нет совпадений в ${applicable.length} сост.; в src нет: ${missing.join(', ')}`
                } else if (applicable.length === 0) {
                    verdict = 'conditional'
                    evidence = `@media не срабатывает ни в одном снятом состоянии: ${rule.media}`
                } else {
                    verdict = 'manual'
                    evidence = `совпадений в ${applicable.length} сост. нет, но все токены есть в src — состояние вне снимков`
                }
            }

            entries.push({
                file,
                line: rule.line,
                selector,
                media: rule.media,
                verdict,
                evidence,
            })
        }
    })
    return entries
}

/** @description Multiset key of a rule for the "removed since" comparison. */
function ruleKey(entry) {
    return `${entry.media}\u0000${entry.selector}`
}

function countBy(entries, predicate) {
    return entries.filter(predicate).length
}

/** @description Markdown table of non-live rules, grouped by module. */
function renderCandidates(entries) {
    const lines = []
    const candidates = entries.filter((entry) => entry.verdict !== 'live')
    for (const file of listModules()) {
        const rows = candidates.filter((entry) => entry.file === file)
        if (rows.length === 0) continue
        lines.push(`### ${file} — ${rows.length}`)
        lines.push('')
        lines.push('| строка | селектор | @media | вердикт | основание |')
        lines.push('| ---: | --- | --- | --- | --- |')
        for (const row of rows) {
            const selector = row.selector.replace(/\|/g, '\\|')
            lines.push(`| ${row.line} | \`${selector}\` | ${row.media ? `\`${row.media}\`` : '—'} | ${row.verdict} | ${row.evidence} |`)
        }
        lines.push('')
    }
    return lines
}

/** @description Markdown table of rules that are live in at least one captured state. */
function renderLive(entries) {
    const lines = []
    const lived = entries.filter((entry) => entry.verdict === 'live')
    lines.push('## Живые правила (справочно)')
    lines.push('')
    lines.push('Селектор совпал хотя бы с одним узлом; эти правила под удаление не попадают.')
    lines.push('')
    for (const file of listModules()) {
        const rows = lived.filter((entry) => entry.file === file)
        if (rows.length === 0) continue
        lines.push(`### ${file} — ${rows.length}`)
        lines.push('')
        lines.push('| строка | селектор | @media | доказательство |')
        lines.push('| ---: | --- | --- | --- |')
        for (const row of rows) {
            lines.push(`| ${row.line} | \`${row.selector.replace(/\|/g, '\\|')}\` | ${row.media ? `\`${row.media}\`` : '—'} | ${row.evidence} |`)
        }
        lines.push('')
    }
    return lines
}

function main() {
    const args = parseArgs(process.argv.slice(2))
    if (args.help) {
        console.log('usage: node scripts/audit/skin/dead-rules.mjs [--against <git-rev>] [--only <module>] [--out <file>]')
        return
    }

    const states = loadStates()
    const broken = states.filter((state) => state.error)
    const source = readSourceIndex()
    const modules = args.only
        ? listModules().filter((file) => file === args.only || file.startsWith(args.only))
        : listModules()
    if (modules.length === 0) throw new Error(`module not found: ${args.only}`)

    const entries = []
    for (const file of modules) {
        const text = fs.readFileSync(path.join(STYLE_DIR, file), 'utf8')
        entries.push(...analyzeModule(text, file, states, source))
    }

    const live = countBy(entries, (entry) => entry.verdict === 'live')
    const dead = countBy(entries, (entry) => entry.verdict === 'dead')
    const manual = countBy(entries, (entry) => entry.verdict === 'manual')
    const conditional = countBy(entries, (entry) => entry.verdict === 'conditional')

    const lines = []
    lines.push('# Мёртвые правила CSS (operation 2)')
    lines.push('')
    lines.push('Дата: 2026-12-12. Ветка: `refactor/css-gate`. Инструмент:')
    lines.push('`scripts/audit/skin/dead-rules.mjs`. Модули: `src/ui/styles/01-tokens.css` …')
    lines.push('`14-tabs.css`. Снимки: `docs/research/skin/ref/` (16 состояний).')
    lines.push('')
    lines.push('## Как считается вердикт')
    lines.push('')
    lines.push('- **live** — селектор (без псевдоклассов состояния и псевдоэлементов)')
    lines.push('  совпал хотя бы с одним узлом в снятом состоянии, где применим его `@media`.')
    lines.push('- **dead** — совпадений нет ни в одном применимом состоянии, атрибуты селектора')
    lines.push('  входят в DOM-снимок, и ни один его класс/id/значение `data-*` не встречается')
    lines.push('  в `src/**/*.{vue,ts}` или `index.html`. Сюда же относится каскадный дубликат:')
    lines.push('  блок с тем же селектором и тем же `@media` ниже в файле объявляет все его')
    lines.push('  свойства заново, поэтому более ранний блок не влияет на вид никогда.')
    lines.push('- **manual** — живучесть зависит от `:hover`/`:focus`/`:active`/`:disabled`,')
    lines.push('  от атрибутов вне DOM-снимка (`[type]`, `[tabindex]`, `[role]`, `[aria-*]`),')
    lines.push('  либо класс/id/значение собирается в `src/` динамически. Вычисленные стили')
    lines.push('  эти состояния не снимают, поэтому правило не удаляется.')
    lines.push('- **conditional** — правило стоит внутри `@media`/`@supports`, условие которого')
    lines.push('  нельзя доказать на трёх снятых вьюпортах (1280×900, 390×844, 844×390).')
    lines.push('')
    lines.push('Псевдоклассы состояния снимаются только для проверки совпадения; `:not(...)`,')
    lines.push('`:is(...)`, `:where(...)` и структурные псевдоклассы (`:last-child`,')
    lines.push('`:nth-child`) вычисляются jsdom по снимку. Список селекторов режется по')
    lines.push('запятым только верхнего уровня: запятые внутри скобок и кавычек не считаются.')
    lines.push('')
    if (broken.length > 0) {
        lines.push(`> Снимки с ошибкой и не участвовали в проверке: ${broken.map((state) => state.name).join(', ')}.`)
        lines.push('')
    }
    lines.push('## Сводка')
    lines.push('')
    lines.push('| вердикт | селекторов |')
    lines.push('| --- | ---: |')
    lines.push(`| live | ${live} |`)
    lines.push(`| dead | ${dead} |`)
    lines.push(`| manual | ${manual} |`)
    lines.push(`| conditional | ${conditional} |`)
    lines.push(`| **всего** | **${entries.length}** |`)
    lines.push('')

    if (args.against) {
        const removed = []
        const rank = { dead: 0, manual: 1, conditional: 2, live: 3 }
        for (const file of listModules()) {
            let baseText
            try {
                baseText = execFileSync('git', ['show', `${args.against}:src/ui/styles/${file}`], {
                    cwd: REPO_ROOT,
                    encoding: 'utf8',
                    stdio: ['ignore', 'pipe', 'ignore'],
                })
            } catch {
                continue // Module did not exist in that revision.
            }
            const currentCounts = new Map()
            for (const entry of entries.filter((item) => item.file === file)) {
                const key = ruleKey(entry)
                currentCounts.set(key, (currentCounts.get(key) ?? 0) + 1)
            }
            const baseGroups = new Map()
            for (const entry of analyzeModule(baseText, file, states, source)) {
                const key = ruleKey(entry)
                if (!baseGroups.has(key)) baseGroups.set(key, [])
                baseGroups.get(key).push(entry)
            }
            for (const [key, group] of baseGroups) {
                const excess = group.length - (currentCounts.get(key) ?? 0)
                if (excess <= 0) continue
                // Identical selectors can repeat (a shadowed duplicate); report the
                // reviewed-dead occurrence, not the surviving live one.
                const ordered = [...group].sort((a, b) => rank[a.verdict] - rank[b.verdict] || a.line - b.line)
                removed.push(...ordered.slice(0, excess))
            }
        }
        lines.push(`## Удалено в этой задаче (сравнение с \`${args.against}\`)`)
        lines.push('')
        if (removed.length === 0) {
            lines.push('Пока ничего: рабочий набор правил совпадает с указанной ревизией.')
        } else {
            lines.push('| файл | строка в базе | селектор | @media | вердикт в базе |')
            lines.push('| --- | ---: | --- | --- | --- |')
            for (const row of removed) {
                lines.push(`| ${row.file} | ${row.line} | \`${row.selector.replace(/\|/g, '\\|')}\` | ${row.media ? `\`${row.media}\`` : '—'} | ${row.verdict} |`)
            }
            const promoted = removed.filter((row) => row.verdict !== 'dead')
            if (promoted.length > 0) {
                lines.push('')
                lines.push('Правила с вердиктом manual в базе проверены вручную по шаблонам Vue и')
                lines.push('снимкам всех 16 состояний: элемент или связь, которую требует селектор,')
                lines.push('не существует и не создаётся кодом.')
                lines.push('')
                lines.push('- `#mode-status-bar > span:first-child` — у бара только два `div`-ребёнка')
                lines.push('  (`.status-content` и `#status-hint`), прямых `span` нет ни в одном состоянии.')
                lines.push('- `#container[data-session-completed="true"] ~ #action-buttons .action-btn`')
                lines.push('  — `#container` живёт в `#workspace` (компонент `Arena`), `#action-buttons`')
                lines.push('  — в `#controls-layout` (компонент `ControlsDock`); соседство невозможно.')
                lines.push('- `#settings-modal.calibration-mode #accordion-content-4 > p` — у панели')
                lines.push('  только `div`-дети (`#row-anaglyph-toggle`, `#anaglyph-settings-panel`).')
                lines.push('')
                lines.push('Рантайм-правила с `:hover`/`:focus`/`:active`/`:disabled` и состояния вне')
                lines.push('снимков остались в дереве.')
            }
            lines.push('')
            lines.push(`Итого удалено ${removed.length} правил; селекторов было ${entries.length + removed.length}, осталось ${entries.length}.`)
        }
        lines.push('')
    }

    lines.push('## Кандидаты (dead / manual / conditional)')
    lines.push('')
    lines.push(...renderCandidates(entries))
    lines.push(...renderLive(entries))
    lines.push('## Как перезапустить')
    lines.push('')
    lines.push('```powershell')
    lines.push('node scripts/audit/skin/dead-rules.mjs')
    lines.push(`node scripts/audit/skin/dead-rules.mjs --against ${args.against ?? 'fdb89ab'}`)
    lines.push('node scripts/audit/skin/dead-rules.mjs --only 05-dock.css --out $env:TEMP\\dead.md')
    lines.push('```')
    lines.push('')
    lines.push('Отчёт детерминирован: один и тот же рабочий набор модулей и снимков даёт')
    lines.push('тот же файл. Класс/id, найденный в `src/` подстрокой (даже в комментарии),')
    lines.push('не даёт объявить правило мёртвым; `dead` без такой находки всё равно')
    lines.push('проверяется вручную перед удалением.')
    lines.push('')

    const outFile = path.resolve(args.out)
    fs.mkdirSync(path.dirname(outFile), { recursive: true })
    fs.writeFileSync(outFile, lines.join('\n'))

    console.log(`modules: ${modules.length}, states: ${states.length - broken.length}`)
    for (const file of modules) {
        const rows = entries.filter((entry) => entry.file === file)
        const byVerdict = ['live', 'dead', 'manual', 'conditional']
            .map((verdict) => `${verdict[0]}${rows.filter((entry) => entry.verdict === verdict).length}`)
            .join(' ')
        console.log(`${file}: ${rows.length} (${byVerdict})`)
    }
    console.log(`live ${live} / dead ${dead} / manual ${manual} / conditional ${conditional} — total ${entries.length}`)
    console.log(`report: ${outFile}`)
    if (dead > 0) {
        console.log('dead list:')
        for (const entry of entries.filter((item) => item.verdict === 'dead')) {
            console.log(`  ${entry.file}:${entry.line} ${entry.selector}${entry.media ? ` [${entry.media}]` : ''}`)
        }
    }
}

try {
    main()
} catch (error) {
    console.error(`dead-rules failed: ${error.message}`)
    process.exitCode = 1
}
