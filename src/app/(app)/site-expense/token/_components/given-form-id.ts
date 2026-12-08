// Not a "use client" file on purpose: the server-rendered section table reads
// this id too (a constant exported from a client module is an empty reference
// on the server).
export const GIVEN_FORM_ID = "token-given-form";
