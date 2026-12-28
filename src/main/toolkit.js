/** Piezas para describir los datos que admite cada herramienta. */
export const S = (description, more) => ({ type: 'string', description, ...more });
export const N = (description) => ({ type: 'number', description });
export const B = (description) => ({ type: 'boolean', description });
export const ARR = (items, description) => ({ type: 'array', items, description });
export const OBJ = (properties, required = [], description) => ({ type: 'object', properties, required, ...(description ? { description } : {}) });
export const PACK = S('BP (comportamiento) o RP (recursos)', { enum: ['BP', 'RP'] });
export const PATH = S('Ruta relativa al pack, con /. Ejemplo: entities/zombie.json');
export const OPSLIST = (d) => ARR({ type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true }, d);
