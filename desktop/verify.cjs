// Use the same application, staged resources and Electron fuses. The hidden
// self-check lives only in this disposable verification package.
const { build } = require("./package.json");
module.exports = {
  ...build,
  files: [...build.files, "check.cjs"],
  directories: { ...build.directories, output: "verification" },
};
