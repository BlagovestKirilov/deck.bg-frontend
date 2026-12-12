import React from 'react';

interface ChoiceOption<T extends string> {
    value: T;
    label: string;
    /** Read out instead of the label: "Български" for a pill that shows "БГ". */
    ariaLabel?: string;
    /** The language the label is written in, so a screen reader says it in that language. */
    lang?: string;
}

interface ChoiceProps<T extends string> {
    /** What is being chosen. Shown above the options, and the group's name. */
    legend: string;
    options: ChoiceOption<T>[];
    value: T;
    onChange: (next: T) => void;
    disabled?: boolean;
    /** The legend is still the group's name, only not shown: where the options say it all. */
    legendHidden?: boolean;
    className?: string;
}

/**
 * One of a few options, side by side, chosen with a press.
 *
 * A fieldset of buttons with aria-pressed rather than radio inputs: picking
 * one acts at once, like the switch beside it, so it is a set of buttons and
 * says so. Pressing the one already chosen does nothing.
 */
function Choice<T extends string>({ legend, options, value, onChange, disabled, legendHidden, className }: ChoiceProps<T>) {
    return (
        <fieldset className={className ? `choice ${className}` : 'choice'} disabled={disabled}>
            <legend className={legendHidden ? 'sr-only' : 'choice__legend'}>{legend}</legend>
            <div className="choice__options">
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        className="choice__option"
                        aria-pressed={option.value === value}
                        aria-label={option.ariaLabel}
                        lang={option.lang}
                        onClick={() => {
                            if (option.value !== value) onChange(option.value);
                        }}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

export default Choice;
