package version

// Version is the current GrimCircle semantic version.
// Keep in sync with the root VERSION file (automated via `npm run version:bump` in frontend/).
// Can also be overridden at build time with:
//   go build -ldflags "-X freegrim/backend/internal/version.Version=X.Y.Z"
var Version = "0.2.0"
