/** "a Better Communicator" reads as "Becoming a Better Communicator". */
export const identityHeading = (title) => (/^becoming\b/i.test(title) ? title : `Becoming ${title}`);
