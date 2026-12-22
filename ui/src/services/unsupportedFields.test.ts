import { InstanceField } from "./instances";
import { unsupportedFieldsWithValue } from "./unsupportedFields";

describe("unsupportedFieldsWithValue", () => {
  const field = (label: string, value: unknown, kind: InstanceField["kind"] = "UNSUPPORTED"): InstanceField => ({
    identifier: label,
    label,
    kind,
    value,
    required: false,
    readOnly: false,
  });

  it("leaves out the fields without a value and the supported ones - sorted by label", () => {
    const fields = [field("c", { a: 1 }), field("b", null), field("d", []), field("e", undefined), field("a", 0), field("f", "x", "TEXT")];
    expect(unsupportedFieldsWithValue(fields).map((f) => f.label)).toEqual(["a", "c"]);
  });

  it("keeps the fields with an unsaved value or an unsaved removal", () => {
    const fields = [field("cleared", { a: 1 }), field("added", null), field("empty", null)];
    const values = { cleared: null, added: { b: 2 }, empty: null };
    expect(unsupportedFieldsWithValue(fields, values).map((f) => f.label)).toEqual(["added", "cleared"]);
  });
});
