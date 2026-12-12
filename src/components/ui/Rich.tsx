import React from 'react';

/**
 * A translated sentence with a name or a number in bold: the language files
 * mark it `<b>…</b>`, because where it falls differs between languages. Only
 * that one tag is read; everything else is shown as the text it is.
 */
export const Rich: React.FC<{ text: string }> = ({ text }) => (
    <>
        {text.split(/<b>(.*?)<\/b>/).map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part))}
    </>
);
