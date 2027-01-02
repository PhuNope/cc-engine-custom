// Node compatibility facade; the same contract is used in browsers.
import {createHash} from 'node:crypto';
import {canonical,validatePinsWithHash} from './ab0-wire.mjs';
export {LIMITS,parseCanonical,parseHeader,validateCatalog,validateIndex,canonical} from './ab0-wire.mjs';
export function validatePins(raw,c){return validatePinsWithHash(raw,c,createHash('sha256').update(canonical(c)).digest('hex'));}
