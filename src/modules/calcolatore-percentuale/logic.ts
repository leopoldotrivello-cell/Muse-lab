export function percentuale(valore:number,percentuale:number){return valore*percentuale/100}
export function variazione(iniziale:number,finale:number){return iniziale===0?NaN:(finale-iniziale)/iniziale*100}
