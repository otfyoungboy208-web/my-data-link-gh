import { z } from "zod";

// IDs that come from the database. The database accepts any 8-4-4-4-12 hex ID,
// including the fixed network IDs (10000000-0000-0000-0000-00000000000x), which the
// stricter z.string().uuid() rejects with "Invalid UUID".
export const recordId = z.guid();
