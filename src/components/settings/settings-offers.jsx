"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useData } from "@/hooks/useData";
import { SettingsCard as Card, FormField as Field, ToggleRow, useSettingsDraft } from "./settings-ui";
import { btn, control, cx, fieldError, iconBtn, label, pill } from "@/components/ui/kit";

export function OrderTypeSettings() {
  const { draft, set, errors } = useSettingsDraft();
  const { enabled, types, charges = [] } = draft.orderTypes;
  const [name, setName] = useState("");
  const change = (next) => set("orderTypes.types", next);
  const taken = types.some((type) => type.trim().toLowerCase() === name.trim().toLowerCase());
  function add() {
    if (!name.trim() || taken) return;
    change([...types, name.trim()]);
    setName("");
  }
  // A charge follows its order type when that is renamed, and goes with it.
  const rename = (i, value) => set("orderTypes", { ...draft.orderTypes, types: types.map((type, at) => (at === i ? value : type)), charges: charges.map((charge) => (charge.type === types[i] ? { ...charge, type: value } : charge)) });
  const remove = (i) => set("orderTypes", { ...draft.orderTypes, types: types.filter((_, at) => at !== i), charges: charges.filter((charge) => charge.type !== types[i]) });
  const setCharge = (type, changes) => set("orderTypes.charges", changes === null ? charges.filter((charge) => charge.type !== type) : charges.some((charge) => charge.type === type) ? charges.map((charge) => (charge.type === type ? { ...charge, ...changes } : charge)) : [...charges, { type, label: /deliver/i.test(type) ? "Delivery charge" : "Packing charge", amount: "", per: "BILL" }]);
  const problem = errors["orderTypes.types"] || types.map((_, i) => errors[`orderTypes.types.${i}`]).find(Boolean);
  return (
    <Card title="Order type" description="How the customer takes the order, like Counter, Takeaway or Swiggy. Use your own names.">
      <ToggleRow path="orderTypes.enabled" label="Ask for the order type" description="The cashier picks one for each bill. It is printed on the receipt and shown in Reports." />
      {enabled && (
        <div className="flex flex-col gap-2.5 pt-3" data-setting="orderTypes.types">
          {types.map((type, i) => (
            <div key={i} className="order-type flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <input className={control} aria-label={`Order type ${i + 1}`} maxLength={30} value={type} onChange={(event) => rename(i, event.target.value)} />
                {i === 0 && <span className="shrink-0 text-[12.5px] text-fg-2">Chosen first</span>}
                <button type="button" className={iconBtn} aria-label={`Remove ${type || `order type ${i + 1}`}`} onClick={() => remove(i)}><Trash2 size={17} /></button>
              </div>
              <Charge type={type} at={charges.findIndex((charge) => charge.type === type)} charges={charges} errors={errors} onChange={(changes) => setCharge(type, changes)} />
            </div>
          ))}
          {types.length < 12 && (
            <div className="flex items-center gap-2">
              <input className={control} aria-label="New order type" maxLength={30} placeholder="Another name" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
              <button type="button" className={btn("secondary")} disabled={!name.trim() || taken} onClick={add}><Plus size={16} aria-hidden="true" />Add</button>
            </div>
          )}
          {taken && name.trim() && <p className={fieldError}>{name.trim()} is already in the list</p>}
          {problem && <p className={fieldError} role="alert">{problem}</p>}
        </div>
      )}
    </Card>
  );
}

// Added to the bill by itself when this order type is chosen.
function Charge({ type, at, charges, errors, onChange }) {
  const charge = charges[at], error = (key) => errors[`orderTypes.charges.${at}.${key}`];
  if (!charge) return type.trim() ? <button type="button" className="flex min-h-11 items-center gap-1.5 self-start px-1 text-[13px] font-semibold text-brand-fg hover:underline" onClick={() => onChange({})}><Plus size={15} aria-hidden="true" />Add a packing or delivery charge<span className="sr-only"> for {type}</span></button> : null;
  return (
    <div className="flex flex-col gap-2.5 rounded-control bg-surface-2 p-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className={label}>Name on the bill<input className={control} maxLength={30} aria-invalid={Boolean(error("label"))} value={charge.label} onChange={(event) => onChange({ label: event.target.value })} /></label>
        <label className={label}>Amount in ₹<input className={control} type="number" inputMode="decimal" min="0" step="0.01" placeholder="10" aria-label={`Charge for ${type}`} aria-invalid={Boolean(error("amount"))} value={charge.amount} onChange={(event) => onChange({ amount: event.target.value === "" ? "" : Number(event.target.value) })} /></label>
      </div>
      {(error("label") || error("amount")) && <p className={fieldError}>{error("label") || "Enter the charge"}</p>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`How ${charge.label} is added`}>
        {[["BILL", "Once for each bill"], ["ITEM", "For each item"]].map(([per, text]) => <button key={per} type="button" className={pill} aria-pressed={charge.per === per} onClick={() => onChange({ per })}>{text}</button>)}
        <button type="button" className={cx(btn("dangerText"), "ml-auto")} onClick={() => onChange(null)}>Remove charge</button>
      </div>
    </div>
  );
}

const days = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]];
export function HappyHourSettings() {
  const { draft, set } = useSettingsDraft();
  const { enabled, rules } = draft.happyHour;
  const add = () => set("happyHour.rules", [...rules, { name: "Happy hour", days: days.map(([day]) => day), from: "16:00", to: "18:00", type: "percentage", value: 10, categories: [] }]);
  return (
    <Card title="Happy hour" description="Lower prices on the days and times you choose. They start and stop by themselves.">
      <ToggleRow path="happyHour.enabled" label="Happy hour prices" description="If a product already has a discount, the customer gets the bigger one. Combo prices don’t change." />
      {enabled && (
        <div className="flex flex-col gap-3.5 pt-3" data-setting="happyHour.rules">
          {rules.map((rule, i) => <Rule key={i} rule={rule} path={`happyHour.rules.${i}`} onRemove={() => set("happyHour.rules", rules.filter((_, at) => at !== i))} />)}
          {!rules.length && <p className="text-[13.5px] text-fg-2">No times yet. Add the first one.</p>}
          {rules.length < 10 && <button type="button" className={cx(btn("secondary"), "self-start")} onClick={add}><Plus size={16} aria-hidden="true" />Add a time</button>}
        </div>
      )}
    </Card>
  );
}
function Rule({ rule, path, onRemove }) {
  const { set, errors } = useSettingsDraft();
  const categories = useData("/categories").data?.filter((category) => category.active || rule.categories.includes(category._id)) || [];
  const flip = (key, value) => set(`${path}.${key}`, rule[key].includes(value) ? rule[key].filter((item) => item !== value) : [...rule[key], value].sort());
  const error = (key) => errors[`${path}.${key}`] && <p className={fieldError} id={`error-${path}.${key}`}>{errors[`${path}.${key}`]}</p>;
  const time = (key, text) => (
    <label className={label}>
      {text}
      <input type="time" className={control} aria-invalid={Boolean(errors[`${path}.${key}`])} value={rule[key]} onChange={(event) => set(`${path}.${key}`, event.target.value)} />
      {error(key)}
    </label>
  );
  return (
    <div className="happy-hour-rule flex flex-col gap-3.5 rounded-card border border-line p-3.5">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Field path={`${path}.name`} label="Name" max={30} /></div>
        <button type="button" className={iconBtn} aria-label={`Remove ${rule.name}`} onClick={onRemove}><Trash2 size={17} /></button>
      </div>
      <div className="flex flex-col gap-1.5" data-setting={`${path}.days`}>
        <span className="text-[13px] font-semibold">On these days</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
          {days.map(([day, text]) => <button key={day} type="button" className={cx(pill, "px-3")} aria-pressed={rule.days.includes(day)} onClick={() => flip("days", day)}>{text}</button>)}
        </div>
        {error("days")}
      </div>
      <div className="grid gap-3 min-[420px]:grid-cols-2">{time("from", "From")}{time("to", "Until")}</div>
      {rule.from > rule.to && <p className="text-[12.5px] text-fg-2">This runs past midnight into the next day.</p>}
      <div className="sm-grid">
        <Field path={`${path}.type`} label="Kind of discount" options={[["percentage", "Percent (%)"], ["fixed", "Rupees off each item (₹)"]]} />
        <Field path={`${path}.value`} label={rule.type === "percentage" ? "How much (%)" : "How much (₹)"} type="number" min={0} max={rule.type === "percentage" ? 100 : 1000000} step="0.01" />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">On these products</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
          <button type="button" className={pill} aria-pressed={!rule.categories.length} onClick={() => set(`${path}.categories`, [])}>Everything</button>
          {categories.map((category) => <button key={category._id} type="button" className={pill} aria-pressed={rule.categories.includes(category._id)} onClick={() => flip("categories", category._id)}>{category.name}</button>)}
        </div>
      </div>
    </div>
  );
}
