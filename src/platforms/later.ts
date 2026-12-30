/** Reading failed, and not because of the chat: it is to be read again, however often it was tried. */
export const later = (e: unknown): boolean => (e as { later?: unknown } | null)?.later === true;
