// Run by the bundler, not by the program: the day on which this version was built, which is the day of its release.
export const day = (): string => new Date().toISOString().slice(0, 10);
