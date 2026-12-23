import { z } from "zod";
export const customerInput = z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().max(80).optional(), mobile: z.string().trim().regex(/^[0-9+ -]{8,20}$/), email: z.string().email().optional().or(z.literal("")), tags: z.array(z.string().trim().max(40)).max(20).default([]), consentMarketing: z.boolean().default(false) });
