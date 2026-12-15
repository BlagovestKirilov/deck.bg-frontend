import { useSyncExternalStore } from 'react';
import bg from './bg.json';
import en from './en.json';

/**
 * The site's words, one file per language: `bg.json`, the source, and
 * `en.json`, which must have every key `bg.json` has — the line below makes a
 * missing one a compile error. Bulgarian is the default.
 *
 * A text may carry `{name}` for a value filled in, and a counted text is an
 * object `{ "one": …, "other": … }`, picked by the language's own plural rule.
 */
export type Messages = typeof bg;
const ENGLISH: Messages = en;

export type Language = 'bg' | 'en';

const MESSAGES: Record<Language, Messages> = { bg, en: ENGLISH };

/** Every language offered, in the order the switch shows them. */
export const LANGUAGES: readonly Language[] = ['bg', 'en'];

/** Where this device keeps the choice: a guest's, and a signed-in player's copy. */
const STORAGE_KEY = 'lang';

type Plural = { one: string; other: string };

/** "auth.error.badLogin" for every plain text in the files. */
type TextKey<T, P extends string = ''> = {
    [K in keyof T & string]: T[K] extends string
        ? `${P}${K}`
        : T[K] extends Plural
          ? never
          : TextKey<T[K], `${P}${K}.`>;
}[keyof T & string];

/** "ranks.gamesToRank" for every counted text. */
type CountKey<T, P extends string = ''> = {
    [K in keyof T & string]: T[K] extends string
        ? never
        : T[K] extends Plural
          ? `${P}${K}`
          : CountKey<T[K], `${P}${K}.`>;
}[keyof T & string];

export type TKey = TextKey<Messages>;
export type CKey = CountKey<Messages>;
type Vars = Record<string, string | number>;

function isLanguage(value: unknown): value is Language {
    return value === 'bg' || value === 'en';
}

function stored(): Language {
    try {
        const value = localStorage.getItem(STORAGE_KEY);
        return isLanguage(value) ? value : 'bg';
    } catch {
        return 'bg';
    }
}

let current: Language = stored();
const listeners = new Set<() => void>();
// Not when the build renders the rules pages ahead of time: there is no document.
if (typeof document !== 'undefined') document.documentElement.lang = current;

function lookup(language: Language, key: string): unknown {
    return key.split('.').reduce<unknown>(
        (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
        MESSAGES[language],
    );
}

function fill(text: string, vars?: Vars): string {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? inLatin(String(vars[name])) : whole));
}

/**
 * Bulgarian letters as English readers spell them - the official
 * streamlined system, with "Бай" as it is usually written.
 */
const LATIN: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
    к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
    ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya',
};
const WORDS: Record<string, string> = { Бай: 'Bai', Гост: 'Guest' };
const CYRILLIC = /[\u0400-\u04FF]/;

/**
 * In English, a name written in Cyrillic, in Latin letters: the computer
 * players (Бай Спас) and guests (Гост4821). A person's name is Latin already
 * and passes through, and in Bulgarian everything does. Only for showing a
 * name - the name itself, which the server knows the player by, stays as it is.
 */
function inLatin(text: string): string {
    if (current !== 'en' || !CYRILLIC.test(text)) return text;
    return text
        .replace(/[\u0400-\u04FF]+/g, (word) => WORDS[word]
            ?? [...word].map((letter) => {
                const lower = letter.toLowerCase();
                const latin = LATIN[lower] ?? letter;
                return letter === lower ? latin : latin.charAt(0).toUpperCase() + latin.slice(1);
            }).join(''));
}

/** A player's name as this language shows it. See {@link inLatin}. */
export function playerName(name: string): string;
export function playerName(name: string | null | undefined): string | null | undefined;
export function playerName(name: string | null | undefined): string | null | undefined {
    return name == null ? name : inLatin(name);
}

/** A text in the language now chosen. Works outside React too (the API layer's messages). */
export function t(key: TKey, vars?: Vars): string {
    const text = lookup(current, key) ?? lookup('bg', key);
    return typeof text === 'string' ? fill(text, vars) : key;
}

/** A counted text: "1 game", "3 games" — the form the language uses for that number. */
export function tc(key: CKey, count: number, vars?: Vars): string {
    const forms = (lookup(current, key) ?? lookup('bg', key)) as Plural | undefined;
    if (!forms) return key;
    const form = new Intl.PluralRules(current).select(count) === 'one' ? forms.one : forms.other;
    return fill(form, { count, ...vars });
}

export function language(): Language {
    return current;
}

/**
 * Switches the whole site. Remembered on this device; the signed-in player's
 * profile is told separately (`chooseLanguage` in `api/language.ts`), so the
 * choice follows them to another device and into their emails.
 */
export function setLanguage(next: Language): void {
    if (!isLanguage(next) || next === current) return;
    current = next;
    document.documentElement.lang = next;
    try {
        localStorage.setItem(STORAGE_KEY, next);
    } catch {
        // Storage blocked: the choice still holds for this visit.
    }
    listeners.forEach((listener) => listener());
}

/** The language the server has for this account, taken without telling it back. */
export function adoptLanguage(fromProfile: unknown): void {
    if (isLanguage(fromProfile)) setLanguage(fromProfile);
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/**
 * The language, for a component: it draws again when the language changes.
 * `t` and `tc` read the same value, so they are the module's own functions.
 */
export function useLanguage(): { language: Language; t: typeof t; tc: typeof tc } {
    const value = useSyncExternalStore(subscribe, language, language);
    return { language: value, t, tc };
}
