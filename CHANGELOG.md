# Changelog

## [Unreleased]

Bug fixes.

### Added
- The app follows the monday theme (light, dark, black): colours come from tokens that switch with the monday context theme. #2225 (2026-12-06 09:28 +03)
- Integration name and version sent with requests.
- Only account admins can change kwtSMS settings, templates and the login. Members, guests and viewers see the settings read-only. An account admin authorizes kwtSMS once (an Authorize button appears in Settings); sending SMS and automations keep working without it. English and Arabic texts.

### Fixed
- Item names in SMS are sent without links and are cut to 60 characters.
- Bug fixes.

Initial v1 development.
