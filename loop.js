// Write, check, and if it fails, write again knowing what was wrong
export async function writeUntilPasses(write, check, tries = 2) {
  let feedback = null;
  for (let i = 1; i <= tries; i++) {
    const text = await write(feedback);
    feedback = await check(text);              // null means it passed
    if (!feedback) return { ...text, status: "OK", reason: null };
    if (i === tries) return { ...text, status: "HELD", reason: feedback };
  }
}
