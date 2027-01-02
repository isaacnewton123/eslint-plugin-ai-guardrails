/** Primitive scalar values permitted inside serialized JSON payloads. */
export type JsonPrimitive = string | number | boolean | null;

interface JsonRecord {
  [key: string]: JsonValue | undefined;
}

/** Recursive union representing any valid parsed or serializable JSON. */
export type JsonValue = JsonPrimitive | JsonValue[] | JsonRecord;
