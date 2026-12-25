import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const auth = path.resolve(
  import.meta.dirname,
  "../../src/components/features/auth",
);

it.each(readdirSync(auth).filter((file) => file.endsWith("-form.tsx")))(
  "%s underlines its links before the pointer reaches them",
  (file) => {
    expect(readFileSync(path.join(auth, file), "utf8")).not.toContain(
      "hover:underline",
    );
  },
);
