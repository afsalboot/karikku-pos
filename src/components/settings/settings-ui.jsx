"use client";
import Select from "@/components/ui/select";
import { createContext, useContext } from "react";
export const SettingsContext = createContext(null);
export const useSettingsDraft = () => useContext(SettingsContext);
export const getPath = (obj,path) => path.split(".").reduce((v,k)=>v?.[k],obj);
export function setPath(obj,path,value) {const [key,...rest]=path.split(".");const next=rest.length?setPath(obj[key],rest.join("."),value):value;return Array.isArray(obj)?obj.map((item,i)=>i===Number(key)?next:item):{...obj,[key]:next};}
export function SettingsCard({title,description,children}) {return <section className="sm-card"><header><h2>{title}</h2>{description&&<p>{description}</p>}</header>{children}</section>;}
export function FormField({path,label,options,type="text",min,max,step,help,full=false,required=false}) {
 const {draft,set,errors}=useSettingsDraft(), error=errors[path], id="setting-"+path;
 const props={id,value:getPath(draft,path)??"","aria-invalid":Boolean(error),"aria-describedby":error?"error-"+path:undefined,onChange:e=>set(path,type==="number"?(e.target.value===""?"":Number(e.target.value)):e.target.value)};
 return <div className={"sm-field "+(full?"sm-full":"")} data-setting={path}><label htmlFor={id}>{label}{required?" *":""}</label>{options?<Select {...props}>{options.map(o=><option key={Array.isArray(o)?o[0]:o} value={Array.isArray(o)?o[0]:o}>{Array.isArray(o)?o[1]:o}</option>)}</Select>:type==="textarea"?<textarea {...props} maxLength={max}/>:<input {...props} type={type} min={min} max={type==="number"?max:undefined} maxLength={type!=="number"?max:undefined} step={step}/>}
 {error?<small className="sm-error" id={"error-"+path}>{error}</small>:help&&<small>{help}</small>}</div>;
}
export function Switch({checked,onChange,label,disabled=false}) {return <button className="sm-switch" type="button" role="switch" aria-label={label} aria-checked={Boolean(checked)} disabled={disabled} onClick={()=>onChange(!checked)}><span/></button>;}
// One of a few choices, each with a line about what it means: [value, text, note].
export function ChoiceCards({path,label,choices}) {const {draft,set}=useSettingsDraft(),now=getPath(draft,path);return <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" data-setting={path}><legend className="mb-2 text-[15px] font-semibold">{label}</legend><div className="grid gap-2 sm:grid-cols-2">{choices.map(([value,text,note])=><label key={text} className={"flex cursor-pointer items-start gap-3 rounded-card border p-3.5 "+(now===value?"border-brand bg-brand-soft":"border-line")}><input type="radio" name={path} className="mt-0.5 size-5 shrink-0 accent-brand" checked={now===value} onChange={()=>set(path,value)}/><span className="min-w-0"><b className="block text-[14.5px] font-semibold">{text}</b><small>{note}</small></span></label>)}</div></fieldset>;}
// `why` tells what to do first while the switch cannot be used.
export function ToggleRow({path,label,name=label,description,disabled=false,why}) {const {draft,set}=useSettingsDraft(),checked=getPath(draft,path);return <div className="sm-toggle-row" data-setting={path}><div><strong>{label}</strong>{description&&<small>{description}</small>}{disabled&&why&&<small className="sm-why">{why}</small>}</div><span className="sm-toggle-status" aria-hidden="true">{checked?"On":"Off"}</span><Switch label={name} checked={checked} disabled={disabled} onChange={v=>set(path,v)}/></div>;}
