import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {registrationCatalog} from '../scripts/registration-catalog.mjs';

test('registration preserves every country and ordered province without unrelated data',async()=>{
  const {Country,State}=createRequire(import.meta.url)('country-state-city');
  const plugin=registrationCatalog();
  const source=plugin.load(plugin.resolveId('virtual:registration-catalog'));
  const {countries,provinces}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.deepEqual(countries,Country.getAllCountries().map(({isoCode,name,flag})=>({isoCode,name,flag})));
  for(const {isoCode} of countries){
    assert.deepEqual(provinces[isoCode],State.getStatesOfCountry(isoCode).map(s=>[s.isoCode,s.name]));
  }
  assert.ok(Buffer.byteLength(source)<200000);
});
