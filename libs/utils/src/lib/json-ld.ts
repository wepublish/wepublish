export const serializeJsonLd = (schema: object) =>
  JSON.stringify(schema).replace(
    /[<>&\u2028\u2029]/g,
    char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
