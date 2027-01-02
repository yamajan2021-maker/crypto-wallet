import {createRequire} from 'node:module';

// Keep the upstream sorting and the exact labels used by registration.
// Build this once per Vite process. City data never reaches the client.
export function registrationCatalog(){
  let source;
  const id='virtual:registration-catalog';
  return {
    name:'registration-catalog',
    resolveId(name){if(name===id)return '\0'+id},
    load(name){
      if(name!=='\0'+id)return;
      if(source)return source;
      const {Country,State}=createRequire(import.meta.url)('country-state-city');
      const countries=Country.getAllCountries().map(({isoCode,name,flag})=>({isoCode,name,flag}));
      const provinces=Object.fromEntries(countries.map(({isoCode})=>[
        isoCode,State.getStatesOfCountry(isoCode).map(({isoCode,name})=>[isoCode,name])
      ]));
      source='export const countries='+JSON.stringify(countries)+';\n'+
        'export const provinces='+JSON.stringify(provinces)+';';
      return source;
    }
  };
}
