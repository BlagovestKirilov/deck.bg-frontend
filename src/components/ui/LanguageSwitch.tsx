import React from 'react';
import Choice from './Choice';
import { LANGUAGES, Language, useLanguage } from '../../i18n';
import { chooseLanguage } from '../../api/language';

interface LanguageSwitchProps {
    /**
     * `short`: БГ | EN, for a top bar, where the pills speak for themselves.
     * `full`: Български | English under a „Език“ legend.
     * `row`: Български | English, the legend kept for screen readers only —
     * for a settings row, whose own label already says „Език“.
     */
    variant?: 'short' | 'full' | 'row';
    className?: string;
}

/**
 * Picks the language the site is in. Each language is named in itself, so a
 * player who cannot read the one on screen still finds theirs; no flags, since
 * a flag is a country and not a language.
 */
const LanguageSwitch: React.FC<LanguageSwitchProps> = ({ variant = 'short', className }) => {
    const { language, t } = useLanguage();
    const short = variant === 'short';
    return (
        <Choice<Language>
            legend={t('language.legend')}
            legendHidden={variant !== 'full'}
            className={['lang-switch', short ? 'lang-switch--short' : '', className ?? ''].filter(Boolean).join(' ')}
            value={language}
            onChange={chooseLanguage}
            options={LANGUAGES.map((code) => ({
                value: code,
                label: short ? t(code === 'bg' ? 'language.bgShort' : 'language.enShort') : t(`language.${code}`),
                ariaLabel: short ? t(`language.${code}`) : undefined,
                lang: code,
            }))}
        />
    );
};

export default LanguageSwitch;
