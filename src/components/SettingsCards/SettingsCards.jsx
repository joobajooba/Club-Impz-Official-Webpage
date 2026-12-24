// The four settings cards shown in the navbar panel (CardNav). Real radio buttons, checkboxes
// and a slider underneath, so keyboard use and screen readers work as normal.
import { useId, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Tick02Icon } from '@hugeicons/core-free-icons';
import { resetSettings, setSetting, useSettings } from '../../lib/useSettings.js';
import './SettingsCards.css';

const Tick = () => <HugeiconsIcon className="settings__tick" icon={Tick02Icon} strokeWidth={2.5} aria-hidden="true" />; // switch knob

function Choice({ label, setting, options }) {
  const settings = useSettings();
  const groupName = useId();
  return (
    <fieldset className="settings__item">
      <legend className="settings__name">{label}</legend>
      <div className="settings__options" data-count={options.length}>
        {options.map(([value, text]) => (
          <label key={value} className="settings__option">
            <input
              type="radio"
              className="visually-hidden"
              name={groupName}
              value={value}
              checked={settings[setting] === value}
              onChange={() => setSetting(setting, value)}
            />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Switch({ label, setting, on, off }) {
  const settings = useSettings();
  return (
    <label className="settings__item settings__row">
      <span className="settings__name">{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="visually-hidden"
        checked={settings[setting] === on}
        onChange={event => setSetting(setting, event.target.checked ? on : off)}
      />
      <span className="settings__switch" aria-hidden="true">
        <span className="settings__knob"><Tick /></span>
      </span>
    </label>
  );
}

function Volume() {
  const { volume } = useSettings();
  const id = useId();
  return (
    <div className="settings__item">
      <div className="settings__row">
        <label className="settings__name" htmlFor={id}>Master volume</label>
        <output className="settings__value" htmlFor={id}>{volume}%</output>
      </div>
      <input
        id={id}
        type="range"
        className="settings__slider"
        min="0"
        max="100"
        step="5"
        value={volume}
        style={{ '--level': volume / 100 }} /* set through the DOM, which the security policy allows */
        aria-valuetext={`${volume}%`}
        onChange={event => setSetting('volume', Number(event.target.value))}
      />
    </div>
  );
}

function Reset() {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const resetRef = useRef(null);
  const yesRef = useRef(null);
  const ask = () => {
    setDone(false);
    setAsking(true);
    queueMicrotask(() => yesRef.current?.focus());
  };
  const answer = yes => {
    if (yes) resetSettings();
    setAsking(false);
    setDone(yes);
    queueMicrotask(() => resetRef.current?.focus());
  };
  return (
    <div className="settings__item">
      {asking ? (
        <div className="settings__confirm" role="group" aria-label="Reset all settings?">
          <span className="settings__name">Reset all settings?</span>
          <div className="settings__confirm-buttons">
            <button ref={yesRef} type="button" className="settings__button settings__button--strong" onClick={() => answer(true)}>Reset</button>
            <button type="button" className="settings__button" onClick={() => answer(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button ref={resetRef} type="button" className="settings__button" onClick={ask}>Reset to default</button>
      )}
      <p className="settings__status" role="status">{done ? 'Settings reset.' : ''}</p>
    </div>
  );
}

const CARDS = [
  ['Colours', <>
    <Choice label="Theme" setting="theme" options={[['dark', 'Dark'], ['light', 'Light'], ['device', 'Match device']]} />
    <Switch label="High contrast" setting="contrast" on="on" off="off" />
    <Switch label="Reduce see-through effects" setting="transparency" on="reduce" off="normal" />
  </>],
  ['Fonts', <>
    <Choice label="Text size" setting="textSize" options={[['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']]} />
    <Switch label="Easy-to-read font" setting="easyFont" on="on" off="off" />
    <Choice label="Text spacing" setting="spacing" options={[['normal', 'Normal'], ['roomy', 'Roomy']]} />
  </>],
  ['Sounds', <>
    <Switch label="Mute all" setting="mute" on="on" off="off" />
    <Volume />
  </>],
  ['Other', <>
    <Switch label="Reduce motion" setting="motion" on="reduce" off="normal" />
    <Reset />
  </>],
];

// cardRef lets CardNav animate these cards exactly like the menu cards.
export default function SettingsCards({ cardRef }) {
  return CARDS.map(([title, body], index) => (
    <section key={title} ref={element => cardRef(index, element)} className="card-nav__card settings-card" aria-label={title}>
      <h2 className="card-nav__label">{title}</h2>
      {body}
    </section>
  ));
}
