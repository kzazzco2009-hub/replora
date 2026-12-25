import { setupServer } from "msw/node";
import { authHandlers } from "./handlers/auth";
import { draftsHandlers } from "./handlers/drafts";
import { filesHandlers } from "./handlers/files";
import { invitationsHandlers } from "./handlers/invitations";
import { membersHandlers } from "./handlers/members";
import { resultsHandlers } from "./handlers/results";

import { runsHandlers } from "./handlers/runs";
import { scanHandlers } from "./handlers/scan";
import { workflowsHandlers } from "./handlers/workflows";

export const server = setupServer(
  ...authHandlers,
  ...filesHandlers,
  ...draftsHandlers,
  ...runsHandlers,
  ...resultsHandlers,
  ...scanHandlers,
  ...workflowsHandlers,
  ...membersHandlers,
  ...invitationsHandlers,
);
