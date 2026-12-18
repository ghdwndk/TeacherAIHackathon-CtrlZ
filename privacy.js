(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExplorationPrivacy = factory();
})(globalThis, () => {
  const separators = '[\\s()./\\-·‐‑–—]*';
  const phone = new RegExp(`(?<!\\d)(?:(?:\\+?82${separators}(?:0${separators})?)|0)(?:10|11|16|17|18|19|2|3[1-3]|4[1-4]|5[1-5]|6[1-4]|50\\d?|60|70|80)${separators}\\d{3,4}${separators}\\d{4}(?!\\d)`);
  const servicePhone = new RegExp(`(?<!\\d)1[568]\\d{2}${separators}\\d{4}(?!\\d)`);
  const internationalPhone = /(?<!\d)\+(?:\d[\s()./\-·‐‑–—]{0,4}){8,15}(?!\d)/;
  const resident = /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s\-·‐‑–—]*[1-8]\d{6}(?!\d)/;
  const email = /[\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}~-]+\s*@\s*[\p{L}\p{M}\p{N}-]+(?:\s*\.\s*[\p{L}\p{M}\p{N}-]+)+/iu;

  function contains(text) {
    if (typeof text !== 'string') return false;
    const normalized = text.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
    return email.test(normalized) || resident.test(normalized) || phone.test(normalized) ||
      servicePhone.test(normalized) || internationalPhone.test(normalized);
  }

  function containsIn(value) {
    if (typeof value === 'string') return contains(value);
    if (!value || typeof value !== 'object') return false;
    return Object.values(value).some(containsIn);
  }

  return { contains, containsIn };
});
