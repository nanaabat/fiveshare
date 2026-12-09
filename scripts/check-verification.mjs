import fs from "node:fs";

const report = JSON.parse(fs.readFileSync("data/verification-report.json", "utf8"));
const broken = report.schools.filter((school) => school.sourceBroken);
for (const school of report.schools) {
  console.log(
    school.schoolId,
    "fetched",
    school.fetched,
    "verified",
    school.verified,
    school.sourceBroken ? "BROKEN" : "",
  );
}
fs.appendFileSync(process.env.GITHUB_OUTPUT, `broken=${broken.length ? "true" : "false"}\n`);
if (broken.length) {
  console.log("Schools with a failed source and no verified events:", broken.map((school) => school.schoolId).join(", "));
}
