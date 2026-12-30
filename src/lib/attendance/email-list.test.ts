import { describe, expect, it } from "vitest";
import { addEmails, EMAIL_INVALID, EMAIL_TOO_MANY } from "./email-list";

describe("addEmails", () => {
  it("adds typed and pasted addresses, lower-cased, without duplicates", () => {
    expect(addEmails([], "A@x.co,")).toEqual({ list: ["a@x.co"], rest: "", error: null });
    expect(addEmails(["a@x.co"], "a@x.co; b@x.co\nc@x.co").list).toEqual(["a@x.co", "b@x.co", "c@x.co"]);
    expect(addEmails(["a@x.co"], "  ")).toEqual({ list: ["a@x.co"], rest: "", error: null });
  });
  it("keeps what is not valid in the box, with an error", () => {
    expect(addEmails([], "rahul@gmail,")).toEqual({ list: [], rest: "rahul@gmail", error: EMAIL_INVALID });
    expect(addEmails([], "ok@x.co, bad")).toEqual({ list: ["ok@x.co"], rest: "bad", error: EMAIL_INVALID });
  });
  it("stops at 10", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `u${i}@x.co`);
    expect(addEmails(ten, "z@x.co")).toEqual({ list: ten, rest: "z@x.co", error: EMAIL_TOO_MANY });
  });
});
