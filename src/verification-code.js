export function verificationCode(value){
  return String(value).replace(/[۰-۹٠-٩]/g,digit=>String(digit.charCodeAt(0)%16))
    .replace(/\D/g,'').slice(0,6);
}
