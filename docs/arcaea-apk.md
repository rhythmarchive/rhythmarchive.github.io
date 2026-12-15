# Arcaea APK publication

The homepage reads the latest APK manifest through the download gateway and links to the current R2 APK. R2 holds the APK and the gateway's manifest. ROS holds a copy of the small `apk/arcaea/latest.json` manifest. New APK versions are published through the gateway.

- `check-only` discovers the official version without accessing storage.
- `stage-private` validates the APK and verifies the stored R2 object's full SHA-256. It leaves the public manifest unchanged.
- `publish` requires `ARCAEA_R2_ENABLED=true`. Before updating either manifest, it checks the gateway's HEAD and first and last single-byte Range responses against the local APK using `If-Range`. Once it verifies both manifests, it allows cached pointers to expire and rechecks the R2 pointer before retiring the previous managed APK, if eligible. APK payload storage stays on R2 regardless of size.

The [update workflow](../.github/workflows/arcaea-apk-update.yml) uses read-only GitHub permissions. Maintainers manage storage credentials and settings.

The updater and `@rhythm-archive/domain` share the root npm workspace lock. Run `npm ci` at the root, then `npm --workspace tools/arcaea-apk-updater run check -- --mode check-only`. To load local credentials for an explicit maintenance action, set `RHYTHM_ENV_FILE` to an absolute file path outside the repository. No credential file is loaded implicitly. Stats Worker deployment keeps a separate locked toolchain.
