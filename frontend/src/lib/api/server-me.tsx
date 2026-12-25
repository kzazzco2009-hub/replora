"use client";

import { createContext } from "react";

/** True when the server rendered this page with `me`, so hydration may use it at once. */
export const ServerMe = createContext(false);
