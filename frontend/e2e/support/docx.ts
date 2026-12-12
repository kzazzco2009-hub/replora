import { crc32 } from "node:zlib";

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
const DOCUMENT =
  '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Sample paragraph</w:t></w:r></w:p></w:body></w:document>';

/** A ZIP with the given parts stored uncompressed. */
function zip(parts: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const data = Buffer.from(text);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0); // version needed
    fields.writeUInt32LE(crc32(data), 10);
    fields.writeUInt32LE(data.length, 14); // compressed
    fields.writeUInt32LE(data.length, 18); // uncompressed
    fields.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([
      Buffer.from("PK\x03\x04", "latin1"),
      fields,
      Buffer.from(name),
      data,
    ]);
    const central = Buffer.alloc(42);
    central.writeUInt16LE(20, 0); // version made by
    fields.copy(central, 2); // version needed .. name length
    central.writeUInt32LE(offset, 38);
    centrals.push(
      Buffer.concat([
        Buffer.from("PK\x01\x02", "latin1"),
        central,
        Buffer.from(name),
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(locals.length, 4);
  end.writeUInt16LE(locals.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([
    ...locals,
    directory,
    Buffer.from("PK\x05\x06", "latin1"),
    end,
  ]);
}

/** The smallest package the API detects as a Word document; no real content. */
export const sampleDocx = () =>
  zip({ "[Content_Types].xml": CONTENT_TYPES, "word/document.xml": DOCUMENT });
