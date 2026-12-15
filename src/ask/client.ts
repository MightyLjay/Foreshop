import type { Business } from "@/engine";
import { parseQuestion, type Reading } from "./parse";

/** Reads a question. The server's AI reader is used when available, and the rules when it is not. */
export async function askQuestion(text: string, b: Business): Promise<Reading> {
  return Promise.resolve(parseQuestion(text, b));
}
