import { CalendarDays, ChevronDown, Clock3, Search } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { dateValue, timeValue } from "./certificateValues";

export function Picker({
  kind, label, value, legacy, onChange, className = "",
}: {
  kind: "date" | "time";
  label: string;
  value: string;
  legacy?: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const parse = kind === "date" ? dateValue : timeValue;
  const shown = parse(value || legacy);
  const hint = legacy && !shown ? "Previously saved: " + legacy : undefined;
  const Icon = kind === "date" ? CalendarDays : Clock3;

  return <div className={"field " + className}>
    <label htmlFor={id}>{label}</label>
    <div className="pickerControl">
      <input ref={input} id={id} type={kind} value={shown}
        min={kind === "date" ? "0001-01-01" : undefined}
        max={kind === "date" ? "9999-12-31" : undefined}
        aria-describedby={hint ? id + "-legacy" : undefined}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (next === "" || parse(next)) onChange(next);
        }} />
      <button type="button" className="pickerButton" aria-label={"Open " + label.toLowerCase() + " picker"}
        onClick={() => {
          const element = input.current;
          if (!element) return;
          element.focus();
          if (typeof element.showPicker === "function") {
            try { element.showPicker(); } catch { /* The focused field remains editable. */ }
          }
        }}><Icon size={16} /></button>
    </div>
    {hint && <span className="small" id={id + "-legacy"}>{hint} <button type="button" className="clearField" onClick={() => onChange("")}>Clear saved value</button></span>}
  </div>;
}

export interface ChoiceOption { value: string; label: string }

export function SearchableSelect({
  label, options, value, onChange, className = "",
}: {
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.value === value);
  const matches = options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()));

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    trigger.current?.focus();
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = Math.max(0, Math.min(matches.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && matches[active]) {
      event.preventDefault();
      choose(matches[active].value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
  }

  function show() {
    setQuery("");
    setActive(0);
    setOpen(true);
    requestAnimationFrame(() => search.current?.focus());
  }

  return <div className={"field searchableSelect " + className}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label id={id + "-label"} htmlFor={id}>{label}</label>
    <button ref={trigger} id={id} type="button" className="selectTrigger"
      aria-labelledby={id + "-label " + id + "-value"} aria-haspopup="listbox"
      aria-expanded={open}
      onClick={() => open ? setOpen(false) : show()}
      onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); show(); } }}>
      <span id={id + "-value"}>{selected?.label || value || "Select " + label.toLowerCase()}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && <div className="selectPopover">
      <div className="selectSearch"><Search size={15} aria-hidden="true" />
        <input ref={search} role="combobox" aria-label={"Search " + label.toLowerCase()} aria-autocomplete="list"
          aria-controls={id + "-options"} aria-expanded="true"
          aria-activedescendant={matches[active] ? id + "-" + active : undefined}
          value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={handleKeys} />
      </div>
      <ul className="selectOptions" role="listbox" id={id + "-options"} aria-labelledby={id + "-label"}>
        {matches.map((option, index) => <li key={option.value} id={id + "-" + index}
          role="option" aria-selected={option.value === value} className={index === active ? "active" : ""}
          onPointerMove={() => setActive(index)} onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(option.value)}>{option.label}</li>)}
      </ul>
      {!matches.length && <p className="small selectEmpty">No matching options.</p>}
    </div>}
  </div>;
}
