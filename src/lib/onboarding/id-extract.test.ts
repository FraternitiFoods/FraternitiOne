import { describe, expect, it } from "vitest";
import { parseIdExtraction } from "./id-extract";

describe("parseIdExtraction", () => {
  it("PAN: keeps a valid number and name", () => {
    expect(parseIdExtraction("PAN", '{"panNumber":"ABCDE1234F","name":"Jane  Doe"}')).toEqual({
      panNumber: "ABCDE1234F",
      panName: "Jane Doe",
    });
  });

  it("PAN: upper-cases and strips spaces", () => {
    expect(parseIdExtraction("PAN", '{"panNumber":"abcde 1234f","name":null}')).toEqual({ panNumber: "ABCDE1234F" });
  });

  it("PAN: drops a malformed number but keeps the name", () => {
    expect(parseIdExtraction("PAN", '{"panNumber":"ABCDE12345","name":"Jane"}')).toEqual({ panName: "Jane" });
  });

  it("AADHAAR: keeps name and last 4", () => {
    expect(parseIdExtraction("AADHAAR", '{"name":"Jane Doe","last4":"1234"}')).toEqual({
      aadhaarHolderName: "Jane Doe",
      aadhaarLast4: "1234",
    });
  });

  it("AADHAAR: a full 12-digit number is reduced to the last 4, never stored whole", () => {
    expect(parseIdExtraction("AADHAAR", '{"name":"Jane","last4":"1234 5678 9012"}')).toEqual({
      aadhaarHolderName: "Jane",
      aadhaarLast4: "9012",
    });
  });

  it("AADHAAR: fewer than 4 digits is dropped", () => {
    expect(parseIdExtraction("AADHAAR", '{"name":"Jane","last4":"12"}')).toEqual({ aadhaarHolderName: "Jane" });
  });

  it("returns nothing for garbage or non-object answers", () => {
    expect(parseIdExtraction("PAN", "not json")).toEqual({});
    expect(parseIdExtraction("AADHAAR", "null")).toEqual({});
    expect(parseIdExtraction("PAN", "[]")).toEqual({});
  });
});
