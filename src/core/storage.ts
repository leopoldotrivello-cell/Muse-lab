import type { Backup, Preferences } from './types';
const KEY='muse-lab-preferenze-v1';
export const defaultPreferences: Preferences={tema:'chiaro',ultimoModulo:''};
export function loadPreferences(): Preferences { try{return {...defaultPreferences,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{return defaultPreferences} }
export function savePreferences(p:Preferences){localStorage.setItem(KEY,JSON.stringify(p))}
export function makeBackup(p:Preferences):Backup{return{app:'MUSE LAB',versione:1,esportatoIl:new Date().toISOString(),preferenze:p}}
export function parseBackup(text:string):Preferences{const data=JSON.parse(text) as Backup;if(data.app!=='MUSE LAB'||data.versione!==1||!data.preferenze)throw new Error('Backup non valido');return{...defaultPreferences,...data.preferenze}}
