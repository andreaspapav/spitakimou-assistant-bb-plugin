# Storage and recovery

Migration verified on Rex, 17 November 2026. No remaining business-assistant features were implemented.

## Live locations

- Repository: `/home/andreas/workspace/spitakimou-assistant`
- Private remote: https://github.com/papas-coder/spitakimou-assistant
- Installed plugin: `bb-plugin-spitakimou-assistant/` within this repository
- Runtime: `business-ops/` within this repository (config, reports, private Google/Zoho authorization)
- Local backups: `backups/` within this repository, excluded from Git
- BB state: `/home/andreas/.bb`; plugin settings/read receipts and device enrollment remain in BB
- Dashboard: https://papas.getbb.app/plugins/spitakimou-assistant/dashboard

The old `/home/andreas/.bb/thread-storage/spitakimou-assistant` is retained as a rollback copy. It is no longer the active plugin or automation root. Its credentials are sensitive and its runtime will become stale; do not run both copies. Do not delete it until the owner is satisfied with verification and recovery arrangements.

## Source and dependency recovery

Source history starts at checkpoint `9dce306`. Git excludes all runtime config, reports, credentials, `.env*`, dependencies, virtual environments, build output and backups. Inspect `git diff --cached` and `git ls-files` before pushing. The remote must remain private.

Choose either the private GitHub repository or a verified local `source-*.bundle`:

```sh
git clone https://github.com/papas-coder/spitakimou-assistant /new/path/spitakimou-assistant
# Offline alternative:
git clone /path/to/source-TIMESTAMP.bundle /new/path/spitakimou-assistant
cd /new/path/spitakimou-assistant
env -u npm_config_allow_scripts npm ci --ignore-scripts --prefix bb-plugin-spitakimou-assistant
python3 -m venv business-ops/.venv
business-ops/.venv/bin/pip install -r business-ops/requirements-google.lock.txt
bb plugin build bb-plugin-spitakimou-assistant
```

The ignored install scripts are unnecessary for the current source tests/build (no native SQLite test harness is used). Locked manifests recreate dependencies; never copy the old virtual environment to a new path.

## Encrypted local backups

`business-ops/backup.py` uses established GPG symmetric AES-256 encryption. The owner supplied the recovery passphrase via BB's secure form and confirmed a separate copy was saved in their password manager or another independent location. Never commit, print, or store the only recovery key beside the backup. A temporary `.env.backup-recovery` file is excluded from Git and is removed after successful verification and confirmation that the owner saved the passphrase separately.

From the repository root, with reviewed source committed:

```sh
business-ops/.venv/bin/python business-ops/backup.py create
```

This prompts privately for the passphrase, creates a timestamped portable Git bundle and encrypted runtime archive, then verifies both in temporary directories. For a secure noninteractive BB request, use `bb secret request SPITAKIMOU_BACKUP_PASSPHRASE --purpose 'Encrypt local assistant backups' --describe SPITAKIMOU_BACKUP_PASSPHRASE 'Recovery passphrase saved separately by the owner' --write-env /home/andreas/workspace/spitakimou-assistant/.env.backup-recovery`, then add `--passphrase-file /home/andreas/workspace/spitakimou-assistant/.env.backup-recovery` to the backup command. Remove that temporary file after use only once the independent copy is confirmed.

Each encrypted archive includes the entire runtime except recreated dependencies (the script filters these), a manifest of SHA-256 hashes, SQLite online snapshots of BB's main database and automation database, and stored automation scripts and exported records. **The BB snapshots contain private state for the whole BB instance**, including device/account state: keep the archive encrypted. Database snapshots are individually consistent; create backups between scheduled runs for consistency across files. Do not reconnect Google/Zoho during a backup.

```sh
# Test again; does not replace live data:
business-ops/.venv/bin/python business-ops/backup.py verify --archive backups/runtime-TIMESTAMP.tar.gz.gpg
# Decrypt/extract into a NEW directory (refuses an existing destination):
business-ops/.venv/bin/python business-ops/backup.py restore --archive backups/runtime-TIMESTAMP.tar.gz.gpg --destination /tmp/spitakimou-recovery-NEW
```

The verification receipt `backups/verified-*.json` records archive hashes, restored-file count, SQLite integrity, source clone/HEAD comparison and verification time. GPG errors are suppressed to avoid credential leakage. GPG passphrases travel through an anonymous pipe, never command arguments or environment variables. Plaintext staging uses restrictive temporary directories and is removed after the operation. Extracted recovery data remains sensitive; remove the test destination after inspection.

Retention: create a backup after connection/configuration changes and before upgrades, and at least weekly while operating. Keep at least the newest three verified pairs and one verified monthly pair for three months. Retention is manual: there is no automatic deletion. Verify a newer pair before pruning an older pair. Never prune the only verified backup or remove its usable recovery key. Check receipts and available disk space. No extra schedules have been created for backups.

## Restore live operation

1. Restore source to a new directory and decrypt runtime into a separate private temporary directory. Check its manifest/receipt. Copy `runtime/business-ops/` into the recovered source with `rsync -a`, preserving permissions. Directories containing private data must be mode 700 and credential files mode 600. Recreate dependencies as above.
2. On this BB instance, leave its existing settings/KV/device state in place. Install the exact recovered local source with `bb plugin install /new/path/spitakimou-assistant/bb-plugin-spitakimou-assistant --yes`. Do not uninstall first: uninstall deletes plugin state.
3. Set `bb plugin config spitakimou-assistant set businessOpsRoot /new/path/spitakimou-assistant/business-ops`. Preserve `publicOrigin` as `https://papas.getbb.app` on this host; on a new host, explicitly configure its real HTTPS origin.
4. Update each existing automation in place with `--working-directory /new/path/spitakimou-assistant`, its current complete `--env-json` map with only `SPITAKIMOU_ROOT` changed, and `--script-file` pointing to the recovered `monitor.py` (three jobs) or `google_weekly.sh` (Google). Preserve cron, timezone, timeouts, enabled/paused state and `SPITAKIMOU_NOTIFY`. Source changes do not refresh BB's stored script copies automatically. See `schedule-inventory.json`; read live state first to avoid duplicate jobs.
5. On a replacement BB instance, the encrypted `runtime/bb-state/` contains `bb.db`, `automations.db`, `automation-scripts/` and exported records. Full database replacement is an entire-instance recovery: stop BB, snapshot the target first, use a compatible BB version, restore the main DB and automation DB to their original locations, and restore stored scripts. Do not copy stale SQLite WAL/SHM files. Never replace databases underneath a running BB. For selective recovery, import/recreate only the assistant's records through supported BB interfaces; do not overwrite unrelated live state. New-host IDs, paths, remote enrollment and phone notifications need verification. This migration tested database integrity, not a full BB restart on another host.
6. Check plugin status, dashboard/history/read receipts, live read-only Google/Zoho access, and all five automation states, next times and stored paths. Check notification/device enrollment; avoid a test push unless requested. Keep the previous installation until verification passes.

## Verification and limits

Migration validation: 13 Node tests and 33 Python tests passed; TypeScript `tsc --noEmit` and plugin build passed. Local source plugin is running. Dashboard overview, report inbox and historical report rendered in a real browser. Existing report content and read state matched the pre-migration data. Google Search Console/Analytics report queries and Zoho's account read succeeded without new sign-in. All four automation IDs, cron/timezones, enabled/paused states, next-run times and notification environment settings were preserved; stored copies were refreshed and checked. The social reminder remains paused. No customer messages, social posts or Google settings were changed.

The private GitHub source remote is an off-machine source copy once pushed. **Encrypted runtime off-machine backup remains unfinished**: no authorized destination has been identified. Local source and encrypted runtime backups protect against accidental edits, not loss of this machine. Full disaster recovery requires a verified off-machine runtime copy and a usable independently held recovery key. Neither local decryption nor GitHub source alone proves full disaster recovery.

Local recovery drill completed 2026-11-17T23:05Z: the source bundle cloned to a temporary directory with an identical HEAD; GPG decrypted all 69 runtime/BB files and their hashes matched the manifest; both SQLite snapshots passed integrity checks. The explicit restore command also extracted to a separate temporary directory, verified all hashes and mode-600 Google/Zoho credentials, then removed the temporary data. See the latest `backups/verified-*.json` receipt for the exact archive and checksum. The temporary passphrase file was removed after owner confirmation of a separate saved copy.


## Publishing journal added 18 November 2026

Runtime now includes `business-ops/content/publishing/jobs.sqlite` and private `metricool-publishing-oauth.json` / `publishing-media.json`. The journal includes owner approvals, immutable snapshots, per-platform attempts/provider IDs, signed media URLs, pause and reconciliation state; it is sensitive and excluded from Git. `backup.py` uses an online SQLite snapshot for this WAL database and checks its integrity during verification. Restore its complete content/runtime snapshot together, with publishing paused. Never drop/reset uncertain jobs or copy a stale main DB over a live WAL; reconcile Metricool before resuming submissions. Approved delivery objects live under the development Tigris bucket's `spitakimou-content-approved/` prefix. Local originals remain authoritative. Signed links expire after seven days; objects are retained. Follow CONTENT.md's recovery and provider-limit guidance. No new backup destination or existing business automation was changed.


Publishing storage credential isolation update, 18 November 2026: the copied development key file was deleted and is no longer read. The owner must connect a new dedicated bucket through Setup & connections → Approved artwork storage. Both key ID and secret use native BB protected secret settings outside business-ops; do not assume the business-runtime archive contains these new secrets. On recovery, re-enter/reissue the dedicated bucket key through the owner UI and recheck access. Do not inspect or copy unrelated native secret files or any website `.env`. Metadata/health may restore through BB state, but missing/changed keys block delivery until verified. Keep publishing paused during recovery; storage disconnect does not cancel provider schedules.

## Weekly content and performance evidence · 18 November 2026

Weekly batches, reserved draft IDs, research/source hashes, configuration, agent-automation identity, promotion evidence, post metrics, missed age checkpoints, campaign sessions, experiments/reviews and notification claims use `growth-*` records in the existing `content/publishing/jobs.sqlite`. The existing online SQLite backup captures them together with approvals/provider jobs; restore the whole journal and content files together, with publishing and generation paused. The backup now also exports `bb-state/content-automations.json` for project `proj_5x2rusdkjs`; the original Personal automation export is retained. No new credential file is introduced.

After restoration, inspect the actual `bb automation show` for the recorded weekly generation ID before resuming; do not create another recurring automation if one already exists. Reconcile uncertain publishing jobs without resend. Batch UUIDs and claims protect retries, but a stale database restore cannot establish that no newer provider write occurred. Inspect the review queue and the actual provider evidence. See `bb-plugin-spitakimou-assistant/GENERATION.md` for bounded recovery, snapshot/retention semantics and attribution limits. The new workflow does not complete the still-unfinished off-machine encrypted backup route.

## Ranking tracker · 19 December 2026

Runtime now includes `business-ops/seo_tracker.sqlite` (raw Search Console query rows per period, the derived search list, monthly check lists, the owner's captures, page checks, URL Inspection results, diagnoses, actions and alerts) and the generated `reports/seo-ranking-*` files. `backup.py` takes an online snapshot of the database and checks its integrity on verification. The search list and matches are rebuilt from the raw rows on every run, so a restore needs no re-matching; a lost database loses captures and action history, and Search Console only keeps 16 months of figures. A fifth automation, "Spitakimou weekly ranking tracker" (`auto_ltjs_8w-ney`, Mondays 10:45 Europe/Nicosia, `seo_weekly.sh`, `SPITAKIMOU_ROOT` set to business-ops), is recorded in `schedule-inventory.json`; on recovery, update it in place like the Google launcher. The bookmarklet secret lives in plugin KV (`rankings-capture-secret`); a new BB instance generates a new one, so the owner copies the bookmarklet again.
