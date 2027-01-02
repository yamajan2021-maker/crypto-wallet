import {countries,provinces} from 'virtual:registration-catalog';

export const Country={
  getAllCountries:()=>countries,
  getCountryByCode:code=>countries.find(c=>c.isoCode===code)
};
export const State={
  getStatesOfCountry:code=>Object.hasOwn(provinces,code)
    ? provinces[code].map(([isoCode,name])=>({isoCode,name})) : []
};
