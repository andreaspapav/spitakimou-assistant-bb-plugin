# Storage and recovery

Verified 17 November 2026.

## Current live locations

Host: Rex, running BB.

- Plugin source: `/home/andreas/.bb/thread-storage/spitakimou-assistant/bb-plugin-spitakimou-assistant`
- Runtime scripts, config, reports and private connection state: `/home/andreas/.bb/thread-storage/spitakimou-assistant/business-ops`
- This plan and recovery notes: `/home/andreas/.bb/thread-storage/spitakimou-assistant`
- BB-owned installation/settings, dashboard read receipts, automation records and device/account state are managed separately within the BB data directory, `/home/andreas/.bb`.

These live paths are outside the original setup chat workspace and its per-thread storage directory. Archiving the setup chat does not remove these active files. The installation is local to this BB instance; it is not a hosted copy of the code or an off-machine backup.

## Source checkpoint

The local Git repository at the assistant root tracks only source, operating scripts, dependency manifests and documentation. It excludes `.env*`, private OAuth state, reports, local config, research captures, virtual environments, dependencies, build output and generated backup files. Do not add credentials or private business data to a Git remote.

A portable Git bundle under `backups/` contains that source history. Restore into a new directory with:

```sh
git clone /path/to/spitakimou-assistant-source.bundle /path/to/spitakimou-assistant
```

Then inspect the README, install the locked JavaScript and Python dependencies, rebuild the plugin with the installed BB version, install its local directory, and configure `businessOpsRoot` and `publicOrigin` for that host. Use `bb plugin install /absolute/path/to/bb-plugin-spitakimou-assistant`; it may require confirmation of that exact local source. Do not silently install an unrelated remote package.

## Private runtime recovery

The source bundle intentionally cannot restore saved OAuth consent or report history. To preserve those, separately back up the entire live `business-ops` directory and the relevant BB state using encrypted storage, with a recovery key held by the owner. Treat the archive as credential-bearing. No encrypted off-machine runtime backup has been configured yet.

If no private backup is available, recreate the non-secret config and reconnect Google/Zoho/Metricool. Recreate the saved schedules from `schedule-inventory.json` and the scripts after checking the current BB automation CLI. The existing `business-ops/automations.json` may contain older setup details and is not the current inventory. New hosts may have different project/device identifiers and notification enrollment must be rechecked.

The current Google launcher loads live source. Three monitor automations store copies of the monitor script: editing `monitor.py` also requires updating those stored script copies. Schedule inventories are documentation, not backups of BB’s automation database or device enrollment.

A source checkpoint and bundle on the same machine protect against accidental edits. They do not protect against losing the disk, deleting the entire BB directory or losing the host. Off-machine source backup and encrypted runtime backup remain explicit unfinished tasks in PLAN.md.
