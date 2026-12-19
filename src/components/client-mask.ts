import type {ChangeEvent} from 'react';
import {formatCep, formatCpf, formatPhone} from '../lib/client-fields';

const masks={phone:formatPhone,cpf:formatCpf,cep:formatCep};
export type MaskName=keyof typeof masks;
const digits=(s:string)=>s.replace(/\D/g,'');

// Keep the caret next to the same digit when punctuation moves (including a 10→11 digit phone).
export function maskedInput(name:MaskName, stored:string, change:(value:string)=>void) {
  const format=masks[name];
  const value=format(stored);
  return {value,inputMode:'numeric' as const,onChange(event:ChangeEvent<HTMLInputElement>) {
    const el=event.currentTarget;
    const input=el.value;
    let raw=digits(input);
    let offset=digits(input.slice(0,el.selectionStart??input.length)).length;
    const action=(event.nativeEvent as InputEvent).inputType;
    // A native Backspace/Delete on a separator must consume an adjacent digit.
    if(raw===digits(value) && input.length<value.length && action?.startsWith('delete')) {
      if(action==='deleteContentBackward') offset=Math.max(0,offset-1);
      raw=raw.slice(0,offset)+raw.slice(offset+1);
    }
    if(name==='phone' && !raw.startsWith('55') && raw.length>11 && digits(stored).length<=11) raw=raw.slice(0,11);
    const next=format(raw);
    let caret=0, consumed=0;
    while(caret<next.length && consumed<offset) {
      if(/\d/.test(next[caret])) consumed++;
      caret++;
    }
    el.value=next;
    el.setSelectionRange(caret,caret);
    change(name==='cpf'?raw:next);
  }};
}
