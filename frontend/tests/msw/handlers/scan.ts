import { http, HttpResponse } from "msw";
import type { components } from "../../../src/lib/api/schema";

const path = "/api/v1/workspaces/:ws_id/runs/:run_id/scan";

export const scan: components["schemas"]["Scan"] = {
  language: "ar",
  low_confidence: 0.8,
  pages: [
    {
      page: 1,
      lines: [
        { line: 1, text: "أمر شراء", confidence: 0.976 },
        { line: 2, text: "Total 33704.00", confidence: 0.8 },
      ],
    },
    { page: 2, lines: [] },
    {
      page: 3,
      lines: [{ line: 1, text: "رقم الهاف 01298092220", confidence: 0.769 }],
    },
  ],
};

export const scanHandlers = [
  http.get(path, () => HttpResponse.json(scan)),
  http.get(`${path}/pages/:page/image`, ({ params }) =>
    HttpResponse.text(`page ${String(params.page)}`, {
      headers: { "Content-Type": "image/jpeg" },
    }),
  ),
];
