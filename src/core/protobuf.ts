// A small protobuf reader without a schema: enough to walk a message's fields, to read Swiggy's menus
// (which its own restaurant page loads as protobuf). Field numbers are the message's; meaning is the caller's.

export type ProtoValue = number | Uint8Array;
export interface ProtoField {
  no: number;
  /** 0 varint, 1 fixed64, 2 length-delimited, 5 fixed32 */
  wire: 0 | 1 | 2 | 5;
  value: ProtoValue;
}

/** The fields of one message, or undefined when the bytes aren't a well-formed message. */
export function protoFields(buf: Uint8Array): ProtoField[] | undefined {
  const out: ProtoField[] = [];
  let i = 0;
  const varint = (): number | undefined => {
    let n = 0;
    let mul = 1;
    for (let k = 0; k < 10; k++) {
      if (i >= buf.length) return undefined;
      const b = buf[i++];
      n += (b & 0x7f) * mul;
      if (b < 0x80) return n;
      mul *= 128;
    }
    return undefined;
  };
  while (i < buf.length) {
    const key = varint();
    if (key === undefined) return undefined;
    const no = Math.floor(key / 8);
    const wire = key % 8;
    if (no < 1) return undefined;
    if (wire === 0) {
      const v = varint();
      if (v === undefined) return undefined;
      out.push({ no, wire, value: v });
    } else if (wire === 1) {
      if (i + 8 > buf.length) return undefined;
      out.push({ no, wire, value: new DataView(buf.buffer, buf.byteOffset + i, 8).getFloat64(0, true) });
      i += 8;
    } else if (wire === 2) {
      const len = varint();
      if (len === undefined || i + len > buf.length) return undefined;
      out.push({ no, wire, value: buf.subarray(i, i + len) });
      i += len;
    } else if (wire === 5) {
      if (i + 4 > buf.length) return undefined;
      out.push({ no, wire, value: new DataView(buf.buffer, buf.byteOffset + i, 4).getFloat32(0, true) });
      i += 4;
    } else {
      return undefined; // groups (3, 4) and anything else: not a message we read
    }
  }
  return out;
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
/** A length-delimited field as text, or undefined when it isn't UTF-8. */
export function protoText(v: ProtoValue | undefined): string | undefined {
  if (!(v instanceof Uint8Array)) return undefined;
  try {
    return utf8.decode(v);
  } catch {
    return undefined;
  }
}

/** First field with this number. */
export const field = (fields: ProtoField[], no: number): ProtoValue | undefined => fields.find((f) => f.no === no)?.value;

/**
 * Every embedded `google.protobuf.Any` whose type URL ends with `typeName`, anywhere in the message: its value's
 * fields. Walks nested messages (bounded depth); text that happens to parse as a message is harmless here.
 */
export function findAny(buf: Uint8Array, typeName: string, depth = 0, out: ProtoField[][] = []): ProtoField[][] {
  if (depth > 40) return out;
  const fields = protoFields(buf);
  if (!fields) return out;
  const type = protoText(field(fields, 1));
  if (type?.endsWith(typeName) && type.includes('/')) {
    const v = field(fields, 2);
    const inner = v instanceof Uint8Array ? protoFields(v) : undefined;
    if (inner) out.push(inner);
    return out;
  }
  for (const f of fields) if (f.wire === 2 && f.value instanceof Uint8Array && f.value.length > 1) findAny(f.value, typeName, depth + 1, out);
  return out;
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
